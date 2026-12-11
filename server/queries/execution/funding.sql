-- name: InsertFunding :execrows
-- A retried report carries the same id and changes nothing, and writes no
-- second outbox row. The count is the outbox rows written.
WITH inserted AS (
    INSERT INTO execution.fundings (
        id, destination_wallet, purpose, source_family, source_chain, source_address, source_token,
        dest_chain, dest_token, in_atoms, in_scale, quoted_out_atoms, min_out_atoms, out_scale,
        baseline_atoms, adapter, integrator_fee_bps, quote_warnings, approval_expires_at, quoted_at, deployment
    ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING *
)
INSERT INTO execution.outbox (kind, wallet, payload, occurred_at)
SELECT 'execution.funding_quoted', i.destination_wallet, jsonb_build_object(
           'funding_id', i.id, 'purpose', i.purpose, 'source_chain', i.source_chain, 'dest_chain', i.dest_chain,
           'adapter', i.adapter, 'deployment', i.deployment),
       i.quoted_at
FROM inserted i;

-- name: RecordFundingSubmission :execrows
-- The first hash for a funding is kept; a repeat changes nothing and writes
-- no outbox row. The count is the outbox rows written.
WITH sent AS (
    UPDATE execution.fundings SET source_tx_hash = sqlc.arg(source_tx_hash), submitted_at = sqlc.arg(submitted_at)
    WHERE execution.fundings.id = sqlc.arg(id) AND execution.fundings.source_tx_hash IS NULL
    RETURNING *
)
INSERT INTO execution.outbox (kind, wallet, payload, occurred_at)
SELECT 'execution.funding_sent', s.destination_wallet, jsonb_build_object(
           'funding_id', s.id, 'purpose', s.purpose, 'source_chain', s.source_chain, 'dest_chain', s.dest_chain,
           'deployment', s.deployment),
       s.submitted_at
FROM sent s;

-- name: FundingExists :one
SELECT EXISTS (SELECT 1 FROM execution.fundings WHERE id = $1);

-- name: FundingForObservation :one
SELECT (submitted_at IS NOT NULL)::boolean AS submitted, min_out_atoms, out_scale FROM execution.fundings WHERE id = $1;

-- name: RecordFundingVendor :execrows
UPDATE execution.fundings SET
    vendor_status = COALESCE(sqlc.narg(vendor_status), vendor_status),
    dest_tx_ref = COALESCE(dest_tx_ref, sqlc.narg(dest_tx_ref)),
    vendor_checked_at = sqlc.arg(observed_at)
WHERE id = sqlc.arg(id);

-- name: SettleFundingArrived :execrows
-- Arrival is written once; a funding already arrived keeps its first
-- reading. A funding marked stuck that then arrives is settled as arrived.
-- The transaction that credited it, when known, is written by
-- RecordFundingVendor first: sqlc 1.x refuses a SET of dest_tx_ref here.
WITH settled AS (
    UPDATE execution.fundings SET
        outcome = 'arrived', arrival_source = sqlc.arg(arrival_source), arrived_atoms = sqlc.arg(arrived_atoms),
        settled_at = sqlc.arg(settled_at)
    WHERE execution.fundings.id = sqlc.arg(id) AND execution.fundings.submitted_at IS NOT NULL AND (execution.fundings.outcome IS NULL OR execution.fundings.outcome = 'stuck')
    RETURNING *
)
INSERT INTO execution.outbox (kind, wallet, payload, occurred_at)
SELECT 'execution.funding_settled', s.destination_wallet, jsonb_build_object(
           'funding_id', s.id, 'purpose', s.purpose, 'outcome', s.outcome, 'arrival_source', s.arrival_source,
           'deployment', s.deployment),
       s.settled_at
FROM settled s;

-- name: MarkFundingsStuck :many
-- Sent fundings with no arrival, sent before the threshold, become stuck,
-- once. Returns them for the notice.
WITH stuck AS (
    UPDATE execution.fundings SET outcome = 'stuck', settled_at = sqlc.arg(now)
    WHERE execution.fundings.submitted_at IS NOT NULL AND execution.fundings.submitted_at < sqlc.arg(sent_before) AND execution.fundings.outcome IS NULL
    RETURNING *
), events AS (
    INSERT INTO execution.outbox (kind, wallet, payload, occurred_at)
    SELECT 'execution.funding_settled', s.destination_wallet, jsonb_build_object(
               'funding_id', s.id, 'purpose', s.purpose, 'outcome', s.outcome, 'deployment', s.deployment),
           s.settled_at
    FROM stuck s
)
SELECT s.id, s.destination_wallet, s.purpose, s.source_chain, s.source_tx_hash, s.submitted_at, s.adapter
FROM stuck s
ORDER BY s.submitted_at;

-- name: UnarrivedSettlementFundings :many
-- Sent settlement fundings not yet seen arriving and sent after the watch
-- window opened, oldest first, for the reconciler's look at the destination
-- chain. Gas fundings are read only by the web route: the Solana reader
-- here keeps token balances, not lamports.
SELECT id, destination_wallet, dest_token, min_out_atoms, submitted_at
FROM execution.fundings
WHERE submitted_at IS NOT NULL AND submitted_at > sqlc.arg(sent_after) AND purpose = 'settlement'
  AND (outcome IS NULL OR outcome = 'stuck')
ORDER BY submitted_at
LIMIT 50;

-- name: FeeSkippedFundings :one
-- Quotes in a window whose Delora response said the integrator fee was
-- skipped: the integration's fee wallet is not configured.
SELECT count(*) FROM execution.fundings
WHERE recorded_at >= sqlc.arg(since) AND recorded_at < sqlc.arg(until)
  AND quote_warnings @> '[{"code": "INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED"}]';
