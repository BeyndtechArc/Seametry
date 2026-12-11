package gateway_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/BeyndtechArc/Seametry/server/internal/execution"
	"github.com/BeyndtechArc/Seametry/server/internal/gateway"
)

type heldFundings struct {
	fundings     []execution.Funding
	submissions  []execution.FundingSubmission
	observations []execution.FundingObservation
	answer       error
}

func (h *heldFundings) RecordFunding(_ context.Context, funding execution.Funding) error {
	h.fundings = append(h.fundings, funding)
	return h.answer
}

func (h *heldFundings) RecordFundingSubmission(_ context.Context, submission execution.FundingSubmission) error {
	h.submissions = append(h.submissions, submission)
	return h.answer
}

func (h *heldFundings) RecordFundingObservation(_ context.Context, observation execution.FundingObservation) error {
	h.observations = append(h.observations, observation)
	return h.answer
}

const fundingBody = `{
  "id": "7b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a7b", "destination_wallet": "FFyrQgpU4BQ2FLesy6t5MmPUDimPj2ghwChTMrLBN5DM",
  "purpose": "settlement", "source_family": "evm", "source_chain": "base",
  "source_address": "0xd8da6bf26964af9d7eed9e03e53415d37aa96045", "source_token": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "dest_chain": "solana", "dest_token": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "in": {"atoms": "25000000", "scale": 6}, "quoted_out": {"atoms": "24900000", "scale": 6},
  "min_out": {"atoms": "24775500", "scale": 6}, "baseline": {"atoms": "1000000", "scale": 6},
  "adapter": "RELAY", "integrator_fee_bps": 5,
  "quote_warnings": [{"code": "INTEGRATOR_WALLET_NOT_CONFIGURED_FEE_SKIPPED", "message": "fee skipped"}],
  "approval_expires_at": "2026-12-10T09:00:30Z", "quoted_at": "2026-12-10T09:00:00Z", "deployment": "preview"
}`

func TestAFundingReportReachesTheRecordWhole(t *testing.T) {
	held := &heldFundings{}
	handler := gateway.NewHandler(gateway.NewServer(nil, nil).WithFundings(held), gateway.ServiceSecret(reportSecret))
	if response := post(handler, "/v1/internal/activity/fundings", "", fundingBody); response.Code != http.StatusUnauthorized {
		t.Fatalf("without the secret: got %d, want 401", response.Code)
	}
	response := post(handler, "/v1/internal/activity/fundings", reportSecret, fundingBody)
	if response.Code != http.StatusNoContent {
		t.Fatalf("got %d %s, want 204", response.Code, response.Body.String())
	}
	if len(held.fundings) != 1 {
		t.Fatalf("held %d fundings", len(held.fundings))
	}
	f := held.fundings[0]
	if f.MinOut != (execution.Amount{Atoms: "24775500", Scale: 6}) || f.Baseline.Atoms != "1000000" || f.IntegratorFeeBps != 5 ||
		f.SourceChain != "base" || len(f.Warnings) != 1 || f.Warnings[0].Code != execution.FeeSkippedCode || f.Deployment != "preview" {
		t.Fatalf("funding fields lost on the way: %+v", f)
	}
	sub := `{"id": "7b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a7b", "source_tx_hash": "0x5f2d1c4b3a29180716253443526170809f8e7d6c5b4a39281706f5e4d3c2b1a0", "submitted_at": "2026-12-10T09:00:20Z"}`
	if response := post(handler, "/v1/internal/activity/fundings/submissions", reportSecret, sub); response.Code != http.StatusNoContent {
		t.Fatalf("submission: got %d %s", response.Code, response.Body.String())
	}
	obs := `{"id": "7b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a7b", "observed_at": "2026-12-10T09:03:00Z", "vendor_status": "bridge_pending", "arrived": {"atoms": "24800000", "scale": 6}}`
	if response := post(handler, "/v1/internal/activity/fundings/observations", reportSecret, obs); response.Code != http.StatusNoContent {
		t.Fatalf("observation: got %d %s", response.Code, response.Body.String())
	}
	if len(held.submissions) != 1 || len(held.observations) != 1 || held.observations[0].VendorStatus != "bridge_pending" ||
		held.observations[0].Arrived == nil || held.observations[0].Arrived.Atoms != "24800000" {
		t.Fatalf("submission or observation lost on the way: %+v %+v", held.submissions, held.observations)
	}
}

func TestAFundingReportAboutAnUnknownFundingIsA404(t *testing.T) {
	held := &heldFundings{answer: execution.ErrUnknownFunding}
	handler := gateway.NewHandler(gateway.NewServer(nil, nil).WithFundings(held), gateway.ServiceSecret(reportSecret))
	sub := `{"id": "7b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a7b", "source_tx_hash": "0x5f2d1c4b3a29180716253443526170809f8e7d6c5b4a39281706f5e4d3c2b1a0", "submitted_at": "2026-12-10T09:00:20Z"}`
	response := post(handler, "/v1/internal/activity/fundings/submissions", reportSecret, sub)
	if response.Code != http.StatusNotFound || !strings.Contains(response.Body.String(), "funding") {
		t.Fatalf("got %d %s, want 404 naming the funding", response.Code, response.Body.String())
	}
}

func TestWithoutAFundingRecordFundingReportsAreRefused(t *testing.T) {
	handler := gateway.NewHandler(gateway.NewServer(nil, nil), gateway.ServiceSecret(reportSecret))
	if response := post(handler, "/v1/internal/activity/fundings", reportSecret, fundingBody); response.Code != http.StatusServiceUnavailable {
		t.Fatalf("got %d, want 503", response.Code)
	}
}
