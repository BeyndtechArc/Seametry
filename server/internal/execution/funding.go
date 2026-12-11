package execution

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/BeyndtechArc/Seametry/server/internal/solana"
	"github.com/BeyndtechArc/Seametry/server/internal/store/executiondb"
)

// FundingStuckAfter is how long a sent funding may go unseen at its
// destination before the team is told. Delora's bridges usually deliver in
// minutes; an hour is a policy choice, not a vendor promise.
const FundingStuckAfter = time.Hour

// fundingWatch is how long after sending the reconciler keeps looking for a
// funding's arrival, stuck or not. Past it the Admin still shows the row;
// the chain is no longer read for it every pass.
const fundingWatch = 24 * time.Hour

// FeeSkippedCode is the Delora quote warning that says the integrator fee
// was not charged because the integration has no fee wallet configured.
const FeeSkippedCode = "INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED"

type QuoteWarning struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// Funding is a Fund step quote as the web route approved it. Amounts are
// the quote's, in source and destination atoms; Baseline is the destination
// wallet's balance of DestToken when the quote was made, in the output's
// scale, which is what arrival is measured against.
type Funding struct {
	ID                                                                                [16]byte
	DestinationWallet, Purpose, SourceFamily, SourceChain, SourceAddress, SourceToken string
	DestChain, DestToken                                                              string
	In, QuotedOut, MinOut, Baseline                                                   Amount
	Adapter                                                                           string
	IntegratorFeeBps                                                                  int
	Warnings                                                                          []QuoteWarning
	ApprovalExpiresAt, QuotedAt                                                       time.Time
	Deployment                                                                        string
}

type FundingSubmission struct {
	ID           [16]byte
	SourceTxHash string
	SubmittedAt  time.Time
}

// FundingObservation is what the web route saw while the holder waited:
// Delora's status word, which is kept and never settles anything, and the
// destination wallet's rise since the quote when it reached the minimum.
type FundingObservation struct {
	ID           [16]byte
	ObservedAt   time.Time
	VendorStatus string
	DestTxRef    string
	Arrived      *Amount
}

// StuckFunding is a sent funding the reconciler has just marked stuck.
type StuckFunding struct {
	ID           [16]byte
	Wallet       string
	Purpose      string
	SourceChain  string
	SourceTxHash string
	SubmittedAt  time.Time
	Adapter      string
}

// FundingChain is what the reconciler reads to find a funding's arrival;
// *solana.Client is one.
type FundingChain interface {
	GetTokenAccountsByOwnerAndMint(ctx context.Context, owner, mint string) ([]string, error)
	GetSignaturesForAddress(ctx context.Context, address, before string, limit int) ([]solana.SignatureInfo, error)
	GetTransaction(ctx context.Context, signature string) (*solana.Transaction, error)
}

// ErrUnknownFunding answers a report about a funding id no quote report
// carried: its quote report was lost, or never sent.
var ErrUnknownFunding = errors.New("execution: no recorded funding carries this id")

var (
	wideAtoms       = regexp.MustCompile(`^[0-9]{1,40}$`)
	evmHash         = regexp.MustCompile(`^0x[0-9a-f]{64}$`)
	fundingPurposes = map[string]bool{"settlement": true, "gas": true}
	sourceFamilies  = map[string]bool{"evm": true, "svm": true}
)

func (a Amount) wide(field string) (pgtype.Numeric, int16, error) {
	n, err := numeric(field+".atoms", a.Atoms, wideAtoms)
	if err != nil {
		return n, 0, err
	}
	if a.Scale < 0 || a.Scale > 18 {
		return n, 0, Invalid{fmt.Sprintf("%s.scale %d is outside 0 to 18", field, a.Scale)}
	}
	return n, int16(a.Scale), nil
}

func required(field, value string, limit int) error {
	if value == "" {
		return Invalid{field + " is empty"}
	}
	return capped(field, value, limit)
}

func (f Funding) params() (executiondb.InsertFundingParams, error) {
	fail := func(err error) (executiondb.InsertFundingParams, error) {
		return executiondb.InsertFundingParams{}, err
	}
	if err := address("destination_wallet", f.DestinationWallet); err != nil {
		return fail(err)
	}
	if !fundingPurposes[f.Purpose] {
		return fail(Invalid{fmt.Sprintf("purpose %q is not settlement or gas", f.Purpose)})
	}
	if !sourceFamilies[f.SourceFamily] {
		return fail(Invalid{fmt.Sprintf("source_family %q is not evm or svm", f.SourceFamily)})
	}
	for field, value := range map[string]string{"source_chain": f.SourceChain, "dest_chain": f.DestChain, "adapter": f.Adapter} {
		if err := required(field, value, 40); err != nil {
			return fail(err)
		}
	}
	for field, value := range map[string]string{"source_address": f.SourceAddress, "source_token": f.SourceToken, "dest_token": f.DestToken} {
		if err := required(field, value, 64); err != nil {
			return fail(err)
		}
	}
	in, inScale, err := f.In.wide("in")
	if err != nil {
		return fail(err)
	}
	if in.Int.Sign() == 0 {
		return fail(Invalid{"in.atoms is zero; a funding sends something"})
	}
	out, outScale, err := f.QuotedOut.wide("quoted_out")
	if err != nil {
		return fail(err)
	}
	minOut, minScale, err := f.MinOut.wide("min_out")
	if err != nil {
		return fail(err)
	}
	if minScale != outScale {
		return fail(Invalid{fmt.Sprintf("min_out.scale %d differs from quoted_out's %d; both are the output's", minScale, outScale)})
	}
	if minOut.Int.Cmp(out.Int) > 0 {
		return fail(Invalid{fmt.Sprintf("min_out.atoms %s is above quoted_out %s", f.MinOut.Atoms, f.QuotedOut.Atoms)})
	}
	baseline, baselineScale, err := f.Baseline.wide("baseline")
	if err != nil {
		return fail(err)
	}
	if baselineScale != outScale {
		return fail(Invalid{fmt.Sprintf("baseline.scale %d differs from quoted_out's %d; arrival is measured in the output's atoms", baselineScale, outScale)})
	}
	if f.IntegratorFeeBps < 0 || f.IntegratorFeeBps > 1000 {
		return fail(Invalid{fmt.Sprintf("integrator_fee_bps %d is outside 0 to 1000", f.IntegratorFeeBps)})
	}
	if len(f.Warnings) > 10 {
		return fail(Invalid{fmt.Sprintf("warnings holds %d; at most 10 are kept", len(f.Warnings))})
	}
	for i, w := range f.Warnings {
		if !reasonPattern.MatchString(w.Code) {
			return fail(Invalid{fmt.Sprintf("warnings[%d].code %q is not 1 to 80 capital letters, digits or underscores", i, w.Code)})
		}
		if err := capped(fmt.Sprintf("warnings[%d].message", i), w.Message, 500); err != nil {
			return fail(err)
		}
	}
	if !deployments[f.Deployment] {
		return fail(Invalid{fmt.Sprintf("deployment %q is not production, preview or development", f.Deployment)})
	}
	if f.QuotedAt.IsZero() || f.ApprovalExpiresAt.IsZero() {
		return fail(Invalid{"quoted_at or approval_expires_at is missing"})
	}
	warnings := f.Warnings
	if warnings == nil {
		warnings = []QuoteWarning{}
	}
	encoded, err := json.Marshal(warnings)
	if err != nil {
		return fail(fmt.Errorf("execution: encoding quote warnings: %w", err))
	}
	return executiondb.InsertFundingParams{
		ID: pgtype.UUID{Bytes: f.ID, Valid: true}, DestinationWallet: f.DestinationWallet, Purpose: f.Purpose,
		SourceFamily: f.SourceFamily, SourceChain: f.SourceChain, SourceAddress: f.SourceAddress, SourceToken: f.SourceToken,
		DestChain: f.DestChain, DestToken: f.DestToken, InAtoms: in, InScale: inScale, QuotedOutAtoms: out, MinOutAtoms: minOut,
		OutScale: outScale, BaselineAtoms: baseline, Adapter: f.Adapter, IntegratorFeeBps: int32(f.IntegratorFeeBps),
		QuoteWarnings: encoded, ApprovalExpiresAt: pgtype.Timestamptz{Time: f.ApprovalExpiresAt.UTC(), Valid: true},
		QuotedAt: pgtype.Timestamptz{Time: f.QuotedAt.UTC(), Valid: true}, Deployment: f.Deployment,
	}, nil
}

// RecordFunding writes a Fund step quote and its wallet together. A funding
// never decides a wallet's first source: that is the first purchase quote's.
// A funding id already recorded changes nothing.
func (r *Report) RecordFunding(ctx context.Context, funding Funding) (err error) {
	params, err := funding.params()
	if err != nil {
		return err
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("execution: opening the funding transaction: %w", err)
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback(ctx)
		}
	}()
	q := r.q.WithTx(tx)
	if err = q.TouchWallet(ctx, executiondb.TouchWalletParams{Address: funding.DestinationWallet, SeenAt: params.QuotedAt}); err != nil {
		return fmt.Errorf("execution: recording wallet %s: %w", funding.DestinationWallet, err)
	}
	if _, err = q.InsertFunding(ctx, params); err != nil {
		return fmt.Errorf("execution: recording a funding for %s: %w", funding.DestinationWallet, err)
	}
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("execution: committing a funding for %s: %w", funding.DestinationWallet, err)
	}
	return nil
}

func (r *Report) knownFunding(ctx context.Context, id [16]byte) error {
	exists, err := r.q.FundingExists(ctx, pgtype.UUID{Bytes: id, Valid: true})
	if err != nil {
		return fmt.Errorf("execution: looking up a funding: %w", err)
	}
	if !exists {
		return ErrUnknownFunding
	}
	return nil
}

// RecordFundingSubmission writes the source transaction hash the holder's
// wallet reported. The first is kept; a repeat changes nothing.
func (r *Report) RecordFundingSubmission(ctx context.Context, submission FundingSubmission) error {
	if !evmHash.MatchString(submission.SourceTxHash) {
		return Invalid{fmt.Sprintf("source_tx_hash %q is not 0x and 64 lowercase hex characters", submission.SourceTxHash)}
	}
	if submission.SubmittedAt.IsZero() {
		return Invalid{"submitted_at is missing"}
	}
	written, err := r.q.RecordFundingSubmission(ctx, executiondb.RecordFundingSubmissionParams{
		SourceTxHash: pgtype.Text{String: submission.SourceTxHash, Valid: true},
		SubmittedAt:  pgtype.Timestamptz{Time: submission.SubmittedAt.UTC(), Valid: true},
		ID:           pgtype.UUID{Bytes: submission.ID, Valid: true},
	})
	if err != nil {
		return fmt.Errorf("execution: recording a funding submission: %w", err)
	}
	if written == 0 {
		return r.knownFunding(ctx, submission.ID)
	}
	return nil
}

// RecordFundingObservation keeps Delora's status word and, when the web
// route measured the destination wallet's rise reaching the quote's
// minimum, settles the funding as arrived from that balance reading.
func (r *Report) RecordFundingObservation(ctx context.Context, observation FundingObservation) error {
	if observation.ObservedAt.IsZero() {
		return Invalid{"observed_at is missing"}
	}
	if err := capped("vendor_status", observation.VendorStatus, 40); err != nil {
		return err
	}
	if err := capped("dest_tx_ref", observation.DestTxRef, 100); err != nil {
		return err
	}
	key := pgtype.UUID{Bytes: observation.ID, Valid: true}
	at := pgtype.Timestamptz{Time: observation.ObservedAt.UTC(), Valid: true}
	row, err := r.q.FundingForObservation(ctx, key)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrUnknownFunding
	}
	if err != nil {
		return fmt.Errorf("execution: looking up a funding: %w", err)
	}
	if !row.Submitted {
		return Invalid{"the funding has no recorded submission; nothing was sent to observe"}
	}
	var arrived pgtype.Numeric
	if observation.Arrived != nil {
		atoms, scale, err := observation.Arrived.wide("arrived")
		if err != nil {
			return err
		}
		if scale != row.OutScale {
			return Invalid{fmt.Sprintf("arrived.scale %d differs from the funding's output scale %d", scale, row.OutScale)}
		}
		if atoms.Int.Cmp(whole(row.MinOutAtoms)) < 0 {
			return Invalid{fmt.Sprintf("arrived.atoms %s is below the quote's minimum %s; that is not an arrival", observation.Arrived.Atoms, whole(row.MinOutAtoms))}
		}
		arrived = atoms
	}
	if observation.VendorStatus != "" || observation.DestTxRef != "" {
		if _, err := r.q.RecordFundingVendor(ctx, executiondb.RecordFundingVendorParams{
			VendorStatus: optionalText(observation.VendorStatus), DestTxRef: optionalText(observation.DestTxRef), ObservedAt: at, ID: key,
		}); err != nil {
			return fmt.Errorf("execution: recording a funding's vendor status: %w", err)
		}
	}
	if arrived.Valid {
		if _, err := r.q.SettleFundingArrived(ctx, executiondb.SettleFundingArrivedParams{
			ArrivalSource: pgtype.Text{String: "balance", Valid: true}, ArrivedAtoms: arrived, SettledAt: at, ID: key,
		}); err != nil {
			return fmt.Errorf("execution: settling a funding as arrived: %w", err)
		}
	}
	return nil
}

// ReconcileFundings looks on Solana for the transaction that credited each
// sent settlement funding's wallet with at least the quote's minimum since
// it was sent, and settles it as arrived from that transaction. Then any
// funding sent more than FundingStuckAfter ago and still unseen is marked
// stuck and returned for Alert. A failure reading one funding is returned
// with the rest still settled.
func (r *Report) ReconcileFundings(ctx context.Context, chain FundingChain, now time.Time) ([]StuckFunding, error) {
	pending, err := r.q.UnarrivedSettlementFundings(ctx, pgtype.Timestamptz{Time: now.Add(-fundingWatch).UTC(), Valid: true})
	if err != nil {
		return nil, fmt.Errorf("execution: reading unarrived fundings: %w", err)
	}
	var problems []error
	for _, funding := range pending {
		credit, amount, err := findCredit(ctx, chain, funding)
		if err != nil {
			problems = append(problems, err)
			continue
		}
		if credit == "" {
			continue
		}
		at := pgtype.Timestamptz{Time: now.UTC(), Valid: true}
		if _, err := r.q.RecordFundingVendor(ctx, executiondb.RecordFundingVendorParams{DestTxRef: optionalText(credit), ObservedAt: at, ID: funding.ID}); err != nil {
			problems = append(problems, fmt.Errorf("execution: recording %s on a funding: %w", credit, err))
			continue
		}
		if _, err := r.q.SettleFundingArrived(ctx, executiondb.SettleFundingArrivedParams{
			ArrivalSource: pgtype.Text{String: "transaction", Valid: true}, ArrivedAtoms: pgtype.Numeric{Int: amount, Valid: true}, SettledAt: at, ID: funding.ID,
		}); err != nil {
			problems = append(problems, fmt.Errorf("execution: settling a funding from %s: %w", credit, err))
		}
	}
	rows, err := r.q.MarkFundingsStuck(ctx, executiondb.MarkFundingsStuckParams{
		Now: pgtype.Timestamptz{Time: now.UTC(), Valid: true}, SentBefore: pgtype.Timestamptz{Time: now.Add(-FundingStuckAfter).UTC(), Valid: true},
	})
	if err != nil {
		problems = append(problems, fmt.Errorf("execution: marking stuck fundings: %w", err))
	}
	stuck := make([]StuckFunding, 0, len(rows))
	for _, row := range rows {
		stuck = append(stuck, StuckFunding{ID: row.ID.Bytes, Wallet: row.DestinationWallet, Purpose: row.Purpose, SourceChain: row.SourceChain,
			SourceTxHash: row.SourceTxHash.String, SubmittedAt: row.SubmittedAt.Time, Adapter: row.Adapter})
	}
	return stuck, errors.Join(problems...)
}

// findCredit answers the oldest successful transaction since the funding
// was sent that raised the wallet's balance of the token by at least the
// minimum, or "" when none has yet. Fifty signatures per token account is
// more than a fresh funding wallet sees in the watch window.
func findCredit(ctx context.Context, chain FundingChain, funding executiondb.UnarrivedSettlementFundingsRow) (string, *big.Int, error) {
	accounts, err := chain.GetTokenAccountsByOwnerAndMint(ctx, funding.DestinationWallet, funding.DestToken)
	if err != nil {
		return "", nil, fmt.Errorf("execution: reading %s token accounts: %w", funding.DestinationWallet, err)
	}
	sent := funding.SubmittedAt.Time.Unix()
	for _, account := range accounts {
		entries, err := chain.GetSignaturesForAddress(ctx, account, "", 50)
		if err != nil {
			return "", nil, fmt.Errorf("execution: reading %s history: %w", account, err)
		}
		for _, entry := range slices.Backward(entries) {
			if failed(entry.Err) || entry.BlockTime == nil || *entry.BlockTime < sent {
				continue
			}
			tx, err := chain.GetTransaction(ctx, entry.Signature)
			if err != nil {
				return "", nil, fmt.Errorf("execution: reading %s: %w", entry.Signature, err)
			}
			if tx == nil || failed(tx.Err) {
				continue
			}
			change, _, seen := delta(tx, funding.DestinationWallet, funding.DestToken)
			if seen && change.Cmp(whole(funding.MinOutAtoms)) >= 0 {
				return entry.Signature, change, nil
			}
		}
	}
	return "", nil, nil
}

// whole is a NUMERIC(40,0) as an integer; see atoms for why Int alone is
// not the value.
func whole(value pgtype.Numeric) *big.Int {
	n, _ := new(big.Int).SetString(atoms(value), 10)
	if n == nil {
		return new(big.Int)
	}
	return n
}

// FeeSkippedBetween counts fundings recorded in [since, until) whose quote
// said the integrator fee was skipped.
func (r *Report) FeeSkippedBetween(ctx context.Context, since, until time.Time) (int64, error) {
	n, err := r.q.FeeSkippedFundings(ctx, executiondb.FeeSkippedFundingsParams{
		Since: pgtype.Timestamptz{Time: since.UTC(), Valid: true}, Until: pgtype.Timestamptz{Time: until.UTC(), Valid: true},
	})
	if err != nil {
		return 0, fmt.Errorf("execution: counting fee-skipped fundings: %w", err)
	}
	return n, nil
}
