import type { components } from "@seametry/api-types";
import type { FundTerms } from "./approval";
import type { DeloraQuote } from "./validate";

// The bodies Execution's funding record accepts (contracts/openapi/
// openapi.yaml, ActivityFunding*), built from what the fund routes hold.
// Pure, so the shape is tested without a Gateway; lib/activity.ts sends them.

export type ActivityFunding = components["schemas"]["ActivityFunding"];
export type ActivityFundingSubmission = components["schemas"]["ActivityFundingSubmission"];
export type ActivityFundingObservation = components["schemas"]["ActivityFundingObservation"];

export function fundingReport({ terms, quote, inScale, deployment, quotedAt }: {
  terms: FundTerms;
  quote: DeloraQuote;
  inScale: number;
  deployment: ActivityFunding["deployment"];
  quotedAt: Date;
}): ActivityFunding {
  const amount = (atoms: string, scale: number) => ({ atoms, scale });
  return {
    id: terms.fundingId,
    destination_wallet: terms.wallet,
    purpose: terms.purpose,
    source_family: "evm",
    source_chain: terms.sourceChain,
    source_address: terms.sourceAddress,
    source_token: terms.sourceToken,
    dest_chain: "solana",
    dest_token: terms.destToken,
    in: amount(terms.amount, inScale),
    quoted_out: amount(quote.outputAmount, terms.outScale),
    min_out: amount(terms.minOut, terms.outScale),
    baseline: amount(terms.baseline, terms.outScale),
    adapter: terms.adapter.slice(0, 40),
    integrator_fee_bps: terms.integratorFeeBps,
    quote_warnings: quote.warnings.slice(0, 10).map((warning) => ({
      code: /^[A-Z0-9_]{1,80}$/.test(warning.code) ? warning.code : "UNRECOGNISED_WARNING_CODE",
      message: warning.message.slice(0, 500),
    })),
    approval_expires_at: terms.expiresAt,
    quoted_at: quotedAt.toISOString(),
    deployment,
  };
}
