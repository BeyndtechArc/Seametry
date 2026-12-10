package execution

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/BeyndtechArc/Seametry/server/internal/liquidity"
	"github.com/BeyndtechArc/Seametry/server/internal/solana"
)

const (
	baseUSDC   = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"
	evmSender  = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045"
	sourceHash = "0x5f2d1c4b3a29180716253443526170809f8e7d6c5b4a39281706f5e4d3c2b1a0"
)

var quotedAt = time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)

func quotedFunding(t *testing.T) Funding {
	t.Helper()
	return Funding{
		ID: id(t), DestinationWallet: holder, Purpose: "settlement", SourceFamily: "evm",
		SourceChain: "base", SourceAddress: evmSender, SourceToken: baseUSDC,
		DestChain: "solana", DestToken: liquidity.USDCMint,
		In: Amount{"25000000", 6}, QuotedOut: Amount{"24900000", 6}, MinOut: Amount{"24775500", 6}, Baseline: Amount{"1000000", 6},
		Adapter: "RELAY", IntegratorFeeBps: 5,
		Warnings:          []QuoteWarning{{Code: "INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED", Message: "fee skipped"}},
		ApprovalExpiresAt: quotedAt.Add(30 * time.Second), QuotedAt: quotedAt, Deployment: "preview",
	}
}

func TestAFundingIsRecordedOnceWithItsOutboxRow(t *testing.T) {
	report, pool := freshReport(t)
	ctx := context.Background()
	funding := quotedFunding(t)
	for range 3 {
		if err := report.RecordFunding(ctx, funding); err != nil {
			t.Fatalf("recording the funding: %v", err)
		}
	}
	if n := count(t, pool, "SELECT count(*) FROM execution.fundings"); n != 1 {
		t.Fatalf("fundings: got %d, want 1", n)
	}
	if n := count(t, pool, "SELECT count(*) FROM execution.outbox WHERE kind = 'execution.funding_quoted'"); n != 1 {
		t.Fatalf("funding_quoted outbox rows: got %d, want 1", n)
	}
	var warnings string
	if err := pool.QueryRow(ctx, "SELECT quote_warnings::text FROM execution.fundings").Scan(&warnings); err != nil || !strings.Contains(warnings, "FEE_SKIPPED") {
		t.Fatalf("quote warnings: got %q (%v), want the fee-skipped warning kept", warnings, err)
	}
	var decided bool
	if err := pool.QueryRow(ctx, "SELECT first_source_at IS NOT NULL FROM execution.wallets").Scan(&decided); err != nil || decided {
		t.Fatalf("a funding decided the wallet's first source (%v); only a quote may", err)
	}
}

func TestAnEighteenDecimalAmountBeyondU64IsKeptExactly(t *testing.T) {
	report, pool := freshReport(t)
	funding := quotedFunding(t)
	funding.In = Amount{"1000000000000000000000", 18}
	if err := report.RecordFunding(context.Background(), funding); err != nil {
		t.Fatalf("recording an 18-decimal amount: %v", err)
	}
	var in string
	if err := pool.QueryRow(context.Background(), "SELECT in_atoms::text FROM execution.fundings").Scan(&in); err != nil || in != "1000000000000000000000" {
		t.Fatalf("in_atoms: got %q (%v)", in, err)
	}
}

func TestAFundingReportIsRefusedNamingWhatIsWrong(t *testing.T) {
	report, _ := freshReport(t)
	cases := map[string]func(*Funding){
		"destination_wallet": func(f *Funding) { f.DestinationWallet = evmSender },
		"purpose":            func(f *Funding) { f.Purpose = "redeem" },
		"source_family":      func(f *Funding) { f.SourceFamily = "cosmos" },
		"min_out.scale":      func(f *Funding) { f.MinOut.Scale = 9 },
		"baseline.scale":     func(f *Funding) { f.Baseline.Scale = 9 },
		"integrator_fee_bps": func(f *Funding) { f.IntegratorFeeBps = 1001 },
		"warnings[0].code":   func(f *Funding) { f.Warnings[0].Code = "lower case" },
		"deployment":         func(f *Funding) { f.Deployment = "staging" },
		"in.atoms":           func(f *Funding) { f.In.Atoms = "0" },
		"min_out.atoms":      func(f *Funding) { f.MinOut.Atoms = "24900001" },
	}
	for field, mutate := range cases {
		funding := quotedFunding(t)
		mutate(&funding)
		err := report.RecordFunding(context.Background(), funding)
		var invalid Invalid
		if !errors.As(err, &invalid) || !strings.Contains(invalid.Reason, field) {
			t.Errorf("%s: got %v, want Invalid naming %s", field, err, field)
		}
	}
}

func TestTheFirstSourceHashOfAFundingIsKept(t *testing.T) {
	report, pool := freshReport(t)
	ctx := context.Background()
	funding := quotedFunding(t)
	if err := report.RecordFunding(ctx, funding); err != nil {
		t.Fatal(err)
	}
	first := FundingSubmission{ID: funding.ID, SourceTxHash: sourceHash, SubmittedAt: quotedAt.Add(time.Minute)}
	second := first
	second.SourceTxHash = "0x" + strings.Repeat("ab", 32)
	for _, s := range []FundingSubmission{first, second, first} {
		if err := report.RecordFundingSubmission(ctx, s); err != nil {
			t.Fatalf("recording a submission: %v", err)
		}
	}
	var kept string
	if err := pool.QueryRow(ctx, "SELECT source_tx_hash FROM execution.fundings").Scan(&kept); err != nil || kept != sourceHash {
		t.Fatalf("source_tx_hash: got %q (%v), want the first", kept, err)
	}
	if n := count(t, pool, "SELECT count(*) FROM execution.outbox WHERE kind = 'execution.funding_sent'"); n != 1 {
		t.Fatalf("funding_sent outbox rows: got %d, want 1", n)
	}
}

func TestASubmissionForAnUnknownFundingIsNamedAsSuch(t *testing.T) {
	report, _ := freshReport(t)
	err := report.RecordFundingSubmission(context.Background(), FundingSubmission{ID: id(t), SourceTxHash: sourceHash, SubmittedAt: quotedAt})
	if !errors.Is(err, ErrUnknownFunding) {
		t.Fatalf("got %v, want ErrUnknownFunding", err)
	}
	err = report.RecordFundingSubmission(context.Background(), FundingSubmission{ID: id(t), SourceTxHash: "0xABC", SubmittedAt: quotedAt})
	var invalid Invalid
	if !errors.As(err, &invalid) || !strings.Contains(invalid.Reason, "source_tx_hash") {
		t.Fatalf("a malformed hash: got %v, want Invalid naming source_tx_hash", err)
	}
}

func sentFunding(t *testing.T, report *Report, submitted time.Time) Funding {
	t.Helper()
	funding := quotedFunding(t)
	if err := report.RecordFunding(context.Background(), funding); err != nil {
		t.Fatal(err)
	}
	if err := report.RecordFundingSubmission(context.Background(), FundingSubmission{ID: funding.ID, SourceTxHash: "0x" + strings.Repeat("0", 48) + hexOf(funding.ID[:8]), SubmittedAt: submitted}); err != nil {
		t.Fatal(err)
	}
	return funding
}

func hexOf(b []byte) string {
	const digits = "0123456789abcdef"
	out := make([]byte, 0, 2*len(b))
	for _, c := range b {
		out = append(out, digits[c>>4], digits[c&15])
	}
	return string(out)
}

func TestVendorStatusIsKeptButOnlyAnArrivalReadingSettlesAFunding(t *testing.T) {
	report, pool := freshReport(t)
	ctx := context.Background()
	funding := sentFunding(t, report, quotedAt.Add(time.Minute))
	if err := report.RecordFundingObservation(ctx, FundingObservation{ID: funding.ID, ObservedAt: quotedAt.Add(2 * time.Minute), VendorStatus: "success", DestTxRef: "dest-ref"}); err != nil {
		t.Fatalf("recording a vendor status: %v", err)
	}
	var outcome *string
	var vendor string
	if err := pool.QueryRow(ctx, "SELECT outcome, vendor_status FROM execution.fundings").Scan(&outcome, &vendor); err != nil {
		t.Fatal(err)
	}
	if outcome != nil || vendor != "success" {
		t.Fatalf("after Delora said success: outcome %v, vendor %q; want no outcome and the word kept", outcome, vendor)
	}
	short := Amount{"24775499", 6}
	err := report.RecordFundingObservation(ctx, FundingObservation{ID: funding.ID, ObservedAt: quotedAt.Add(3 * time.Minute), Arrived: &short})
	var invalid Invalid
	if !errors.As(err, &invalid) || !strings.Contains(invalid.Reason, "arrived") {
		t.Fatalf("an arrival below min_out: got %v, want Invalid naming arrived", err)
	}
	enough := Amount{"24800000", 6}
	for range 2 {
		if err := report.RecordFundingObservation(ctx, FundingObservation{ID: funding.ID, ObservedAt: quotedAt.Add(4 * time.Minute), Arrived: &enough}); err != nil {
			t.Fatalf("recording an arrival: %v", err)
		}
	}
	var source string
	if err := pool.QueryRow(ctx, "SELECT outcome, arrival_source FROM execution.fundings").Scan(&outcome, &source); err != nil || outcome == nil || *outcome != "arrived" || source != "balance" {
		t.Fatalf("after the balance rose: outcome %v source %q (%v)", outcome, source, err)
	}
	if n := count(t, pool, "SELECT count(*) FROM execution.outbox WHERE kind = 'execution.funding_settled'"); n != 1 {
		t.Fatalf("funding_settled outbox rows: got %d, want 1", n)
	}
}

func TestAnObservationBeforeAnySubmissionIsRefused(t *testing.T) {
	report, _ := freshReport(t)
	ctx := context.Background()
	funding := quotedFunding(t)
	if err := report.RecordFunding(ctx, funding); err != nil {
		t.Fatal(err)
	}
	enough := Amount{"24800000", 6}
	err := report.RecordFundingObservation(ctx, FundingObservation{ID: funding.ID, ObservedAt: quotedAt, Arrived: &enough})
	var invalid Invalid
	if !errors.As(err, &invalid) {
		t.Fatalf("got %v, want Invalid", err)
	}
	if err := report.RecordFundingObservation(ctx, FundingObservation{ID: id(t), ObservedAt: quotedAt, VendorStatus: "success"}); !errors.Is(err, ErrUnknownFunding) {
		t.Fatalf("an unknown funding: got %v, want ErrUnknownFunding", err)
	}
}

func TestTheReconcilerSettlesAFundingFromTheTransactionThatCreditedTheWallet(t *testing.T) {
	report, pool := freshReport(t)
	ctx := context.Background()
	submitted := quotedAt.Add(time.Minute)
	funding := sentFunding(t, report, submitted)
	at := func(d time.Duration) *int64 { v := submitted.Add(d).Unix(); return &v }
	before, small, credit := signature(0), signature(1), signature(2)
	chain := &fakeHistory{
		fakeChain: fakeChain{txs: map[string]*solana.Transaction{
			small: {Signature: small, BlockTime: at(time.Minute),
				PreTokens:  []solana.TokenBalance{balance(holder, liquidity.USDCMint, "1000000", 6)},
				PostTokens: []solana.TokenBalance{balance(holder, liquidity.USDCMint, "2000000", 6)}},
			credit: {Signature: credit, BlockTime: at(2 * time.Minute),
				PreTokens:  []solana.TokenBalance{balance(holder, liquidity.USDCMint, "2000000", 6)},
				PostTokens: []solana.TokenBalance{balance(holder, liquidity.USDCMint, "26850000", 6)}},
		}},
		entries: []solana.SignatureInfo{
			{Signature: credit, BlockTime: at(2 * time.Minute), Err: json.RawMessage("null")},
			{Signature: small, BlockTime: at(time.Minute), Err: json.RawMessage("null")},
			{Signature: before, BlockTime: at(-time.Hour), Err: json.RawMessage("null")},
		},
	}
	stuck, err := report.ReconcileFundings(ctx, chain, submitted.Add(10*time.Minute))
	if err != nil {
		t.Fatalf("reconciling: %v", err)
	}
	if len(stuck) != 0 {
		t.Fatalf("stuck: got %d, want none", len(stuck))
	}
	var outcome, source, ref, arrived string
	if err := pool.QueryRow(ctx, "SELECT outcome, arrival_source, dest_tx_ref, arrived_atoms::text FROM execution.fundings WHERE id = $1", funding.ID).Scan(&outcome, &source, &ref, &arrived); err != nil {
		t.Fatal(err)
	}
	if outcome != "arrived" || source != "transaction" || ref != credit || arrived != "24850000" {
		t.Fatalf("got outcome %q source %q ref %q arrived %s; want arrived from %s with 24850000", outcome, source, ref, arrived, credit)
	}
}

func TestASentFundingNotSeenArrivingPastTheThresholdIsStuckOnce(t *testing.T) {
	report, pool := freshReport(t)
	ctx := context.Background()
	submitted := quotedAt.Add(time.Minute)
	funding := sentFunding(t, report, submitted)
	chain := &fakeHistory{}
	stuck, err := report.ReconcileFundings(ctx, chain, submitted.Add(FundingStuckAfter-time.Minute))
	if err != nil || len(stuck) != 0 {
		t.Fatalf("before the threshold: %d stuck (%v), want none", len(stuck), err)
	}
	for range 2 {
		stuck, err = report.ReconcileFundings(ctx, chain, submitted.Add(FundingStuckAfter+time.Minute))
		if err != nil {
			t.Fatal(err)
		}
		if len(stuck) > 1 {
			t.Fatalf("stuck: got %d", len(stuck))
		}
	}
	if n := count(t, pool, "SELECT count(*) FROM execution.fundings WHERE outcome = 'stuck'"); n != 1 {
		t.Fatalf("stuck fundings: got %d, want 1", n)
	}
	enough := Amount{"24800000", 6}
	if err := report.RecordFundingObservation(ctx, FundingObservation{ID: funding.ID, ObservedAt: submitted.Add(2 * time.Hour), Arrived: &enough}); err != nil {
		t.Fatal(err)
	}
	var outcome string
	if err := pool.QueryRow(ctx, "SELECT outcome FROM execution.fundings").Scan(&outcome); err != nil || outcome != "arrived" {
		t.Fatalf("a stuck funding that then arrived: got %q (%v), want arrived", outcome, err)
	}
}

func TestFundStepFunnelKindsAreRecognised(t *testing.T) {
	report, pool := freshReport(t)
	kinds := []string{"fund_opened", "fund_quote_shown", "fund_signature_requested", "fund_signature_declined", "fund_sent"}
	events := make([]FunnelEvent, 0, len(kinds))
	for _, kind := range kinds {
		events = append(events, FunnelEvent{Kind: kind, Wallet: holder})
	}
	if err := report.RecordFunnel(context.Background(), "preview", events, quotedAt); err != nil {
		t.Fatalf("recording fund steps: %v", err)
	}
	if n := count(t, pool, "SELECT count(*) FROM execution.funnel_events WHERE kind LIKE 'fund\\_%'"); n != len(kinds) {
		t.Fatalf("recognised fund steps: got %d, want %d", n, len(kinds))
	}
}
