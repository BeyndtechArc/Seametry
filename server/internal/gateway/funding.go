package gateway

import (
	"context"
	"net/http"

	"github.com/BeyndtechArc/Seametry/server/internal/execution"
	"github.com/BeyndtechArc/Seametry/server/internal/gateway/api"
)

// FundingReport is Execution's record of Fund step fundings, as the Gateway
// needs it. *execution.Report satisfies it.
type FundingReport interface {
	RecordFunding(ctx context.Context, funding execution.Funding) error
	RecordFundingSubmission(ctx context.Context, submission execution.FundingSubmission) error
	RecordFundingObservation(ctx context.Context, observation execution.FundingObservation) error
}

// WithFundings gives the Gateway the funding record. Without one, the
// funding operations answer 503 rather than accepting reports they cannot keep.
func (s Server) WithFundings(report FundingReport) Server {
	s.Fundings = report
	return s
}

func (s Server) RecordActivityFunding(ctx context.Context, request api.RecordActivityFundingRequestObject) (api.RecordActivityFundingResponseObject, error) {
	if s.Fundings == nil {
		return api.RecordActivityFundingdefaultApplicationProblemPlusJSONResponse{Body: unconfigured("RecordActivityFunding"), StatusCode: http.StatusServiceUnavailable}, nil
	}
	body := request.Body
	funding := execution.Funding{
		ID: body.Id, DestinationWallet: body.DestinationWallet, Purpose: string(body.Purpose), SourceFamily: string(body.SourceFamily),
		SourceChain: body.SourceChain, SourceAddress: body.SourceAddress, SourceToken: body.SourceToken,
		DestChain: body.DestChain, DestToken: body.DestToken,
		In: activityAmount(body.In), QuotedOut: activityAmount(body.QuotedOut), MinOut: activityAmount(body.MinOut), Baseline: activityAmount(body.Baseline),
		Adapter: body.Adapter, IntegratorFeeBps: body.IntegratorFeeBps,
		ApprovalExpiresAt: body.ApprovalExpiresAt, QuotedAt: body.QuotedAt, Deployment: string(body.Deployment),
	}
	for _, warning := range body.QuoteWarnings {
		funding.Warnings = append(funding.Warnings, execution.QuoteWarning{Code: warning.Code, Message: warning.Message})
	}
	if err := s.Fundings.RecordFunding(ctx, funding); err != nil {
		status, problem := activityProblem("RecordActivityFunding", err)
		return api.RecordActivityFundingdefaultApplicationProblemPlusJSONResponse{Body: problem, StatusCode: status}, nil
	}
	return api.RecordActivityFunding204Response{}, nil
}

func (s Server) RecordActivityFundingSubmission(ctx context.Context, request api.RecordActivityFundingSubmissionRequestObject) (api.RecordActivityFundingSubmissionResponseObject, error) {
	if s.Fundings == nil {
		return api.RecordActivityFundingSubmissiondefaultApplicationProblemPlusJSONResponse{Body: unconfigured("RecordActivityFundingSubmission"), StatusCode: http.StatusServiceUnavailable}, nil
	}
	body := request.Body
	err := s.Fundings.RecordFundingSubmission(ctx, execution.FundingSubmission{ID: body.Id, SourceTxHash: body.SourceTxHash, SubmittedAt: body.SubmittedAt})
	if err != nil {
		status, problem := activityProblem("RecordActivityFundingSubmission", err)
		return api.RecordActivityFundingSubmissiondefaultApplicationProblemPlusJSONResponse{Body: problem, StatusCode: status}, nil
	}
	return api.RecordActivityFundingSubmission204Response{}, nil
}

func (s Server) RecordActivityFundingObservation(ctx context.Context, request api.RecordActivityFundingObservationRequestObject) (api.RecordActivityFundingObservationResponseObject, error) {
	if s.Fundings == nil {
		return api.RecordActivityFundingObservationdefaultApplicationProblemPlusJSONResponse{Body: unconfigured("RecordActivityFundingObservation"), StatusCode: http.StatusServiceUnavailable}, nil
	}
	body := request.Body
	observation := execution.FundingObservation{ID: body.Id, ObservedAt: body.ObservedAt, VendorStatus: optional(body.VendorStatus), DestTxRef: optional(body.DestTxRef)}
	if body.Arrived != nil {
		arrived := activityAmount(*body.Arrived)
		observation.Arrived = &arrived
	}
	if err := s.Fundings.RecordFundingObservation(ctx, observation); err != nil {
		status, problem := activityProblem("RecordActivityFundingObservation", err)
		return api.RecordActivityFundingObservationdefaultApplicationProblemPlusJSONResponse{Body: problem, StatusCode: status}, nil
	}
	return api.RecordActivityFundingObservation204Response{}, nil
}
