-- The Fund step (docs/decisions/2026-12-10-fund-step-and-delora.md): a
-- cross-chain transfer, routed by Delora, that the holder's own wallet signs
-- and sends to put the asset a purchase spends, or the SOL its fees are paid
-- in, into the Solana wallet that will buy. Seametry never holds or sends
-- these funds; the record says what was quoted, what the wallet reported
-- sending, and what the destination chain showed arriving.
--
-- Amounts are NUMERIC(40,0) atoms beside a scale: an 18-decimal EVM token
-- amount does not fit the NUMERIC(20,0) a Solana u64 does. The destination
-- wallet is a Solana wallet in this phase, so it references
-- execution.wallets; the source address is an EVM address and is kept as
-- text, never pasted into the base58 column.
--
-- vendor_status is Delora's word and is never taken as the outcome. outcome
-- 'arrived' is written only from a destination-chain reading: the rise in
-- the wallet's balance since the quote (arrival_source 'balance', read by
-- the web route while the holder waits) or a transaction the reconciler
-- found crediting the wallet (arrival_source 'transaction'). 'stuck' is a
-- sent funding with no arrival after the reconciler's threshold, and a later
-- arrival still replaces it.

-- +goose Up
CREATE TABLE execution.fundings (
    id                  uuid PRIMARY KEY,
    destination_wallet  text NOT NULL REFERENCES execution.wallets (address),
    purpose             text NOT NULL CHECK (purpose IN ('settlement', 'gas')),
    source_family       text NOT NULL CHECK (source_family IN ('evm', 'svm')),
    source_chain        text NOT NULL CHECK (char_length(source_chain) BETWEEN 1 AND 40),
    source_address      text NOT NULL CHECK (char_length(source_address) BETWEEN 1 AND 64),
    source_token        text NOT NULL CHECK (char_length(source_token) BETWEEN 1 AND 64),
    dest_chain          text NOT NULL CHECK (char_length(dest_chain) BETWEEN 1 AND 40),
    dest_token          text NOT NULL CHECK (char_length(dest_token) BETWEEN 1 AND 64),
    in_atoms            numeric(40, 0) NOT NULL CHECK (in_atoms > 0),
    in_scale            smallint NOT NULL CHECK (in_scale BETWEEN 0 AND 18),
    quoted_out_atoms    numeric(40, 0) NOT NULL CHECK (quoted_out_atoms >= 0),
    min_out_atoms       numeric(40, 0) NOT NULL CHECK (min_out_atoms >= 0),
    out_scale           smallint NOT NULL CHECK (out_scale BETWEEN 0 AND 18),
    baseline_atoms      numeric(40, 0) NOT NULL CHECK (baseline_atoms >= 0),
    adapter             text NOT NULL CHECK (char_length(adapter) BETWEEN 1 AND 40),
    integrator_fee_bps  integer NOT NULL CHECK (integrator_fee_bps BETWEEN 0 AND 1000),
    quote_warnings      jsonb NOT NULL DEFAULT '[]',
    approval_expires_at timestamptz NOT NULL,
    quoted_at           timestamptz NOT NULL,
    deployment          text NOT NULL CHECK (deployment IN ('production', 'preview', 'development')),
    source_tx_hash      text UNIQUE CHECK (source_tx_hash ~ '^0x[0-9a-f]{64}$'),
    submitted_at        timestamptz,
    vendor_status       text CHECK (char_length(vendor_status) <= 40),
    vendor_checked_at   timestamptz,
    dest_tx_ref         text CHECK (char_length(dest_tx_ref) <= 100),
    outcome             text CHECK (outcome IN ('arrived', 'stuck')),
    arrival_source      text CHECK (arrival_source IN ('balance', 'transaction')),
    arrived_atoms       numeric(40, 0) CHECK (arrived_atoms > 0),
    settled_at          timestamptz,
    recorded_at         timestamptz NOT NULL DEFAULT now(),
    CHECK ((source_tx_hash IS NULL) = (submitted_at IS NULL)),
    CHECK ((outcome = 'arrived') = (arrival_source IS NOT NULL AND arrived_atoms IS NOT NULL)),
    CHECK ((outcome IS NULL) = (settled_at IS NULL))
);

CREATE INDEX fundings_wallet ON execution.fundings (destination_wallet, quoted_at);
CREATE INDEX fundings_unsettled ON execution.fundings (submitted_at) WHERE submitted_at IS NOT NULL AND (outcome IS NULL OR outcome = 'stuck');

ALTER TABLE execution.outbox
    DROP CONSTRAINT outbox_kind_check,
    ADD CONSTRAINT outbox_kind_check CHECK (kind IN (
        'execution.quoted', 'execution.sent', 'execution.settled', 'execution.funnel_step',
        'execution.funding_quoted', 'execution.funding_sent', 'execution.funding_settled'));

ALTER TABLE execution.funnel_events
    DROP CONSTRAINT funnel_events_kind_check,
    ADD CONSTRAINT funnel_events_kind_check CHECK (kind IN (
        'wallet_connected', 'review_opened', 'signature_requested',
        'signature_declined', 'signature_failed', 'sheet_abandoned',
        'fund_opened', 'fund_quote_shown', 'fund_signature_requested',
        'fund_signature_declined', 'fund_sent',
        'unrecognised'));

-- +goose Down
-- Steps recorded under the new kinds go back to unrecognised, the only
-- shape the old CHECK allows for them, keeping what was sent.
UPDATE execution.funnel_events SET raw_kind = kind, kind = 'unrecognised'
WHERE kind IN ('fund_opened', 'fund_quote_shown', 'fund_signature_requested', 'fund_signature_declined', 'fund_sent');
ALTER TABLE execution.funnel_events
    DROP CONSTRAINT funnel_events_kind_check,
    ADD CONSTRAINT funnel_events_kind_check CHECK (kind IN (
        'wallet_connected', 'review_opened', 'signature_requested',
        'signature_declined', 'signature_failed', 'sheet_abandoned',
        'unrecognised'));
DELETE FROM execution.outbox WHERE kind IN ('execution.funding_quoted', 'execution.funding_sent', 'execution.funding_settled');
ALTER TABLE execution.outbox
    DROP CONSTRAINT outbox_kind_check,
    ADD CONSTRAINT outbox_kind_check CHECK (kind IN ('execution.quoted', 'execution.sent', 'execution.settled', 'execution.funnel_step'));
DROP TABLE execution.fundings;
