import "server-only";

import { feeBpsOf } from "./fee";

export type FundConfig = {
  apiKey: string;
  integrator: string;
  /** Delora's API origin. DELORA_API_URL replaces it only for the offline test fixture. */
  apiUrl: string;
  /** The Seametry funding fee as Delora takes it, a fraction such as 0.0005. */
  fee: string;
  feeBps: number;
  approvalSecret: string;
  mainnetRpcUrl: string;
  /** The most one funding may send, in the source token's atoms (every source is a 6-decimal stablecoin). */
  maxAtoms: bigint;
  blockedCountries: string | undefined;
};

/**
 * Every variable the Fund step needs, named when absent, as allocationConfig
 * does, so a deployment without DELORA_API_KEY answers 503 and nothing else
 * in Allocation changes. The approval secret and RPC are the Allocation's:
 * the Fund step signs its own tokens under its own domain (fund/approval.ts).
 */
export function fundConfig(): { config: FundConfig } | { missing: string[] } {
  const required = {
    DELORA_API_KEY: process.env.DELORA_API_KEY?.trim(),
    DELORA_INTEGRATOR: process.env.DELORA_INTEGRATOR?.trim(),
    ALLOCATION_APPROVAL_SECRET: process.env.ALLOCATION_APPROVAL_SECRET?.trim(),
    MAINNET_RPC_URL: process.env.MAINNET_RPC_URL?.trim(),
    FUNDING_MAX_ATOMS: process.env.FUNDING_MAX_ATOMS?.trim(),
  };
  const missing = Object.entries(required).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) return { missing };
  if (!/^\d{1,30}$/.test(required.FUNDING_MAX_ATOMS!) || BigInt(required.FUNDING_MAX_ATOMS!) === 0n) {
    return { missing: [`FUNDING_MAX_ATOMS as a positive count of atoms (it is "${required.FUNDING_MAX_ATOMS}")`] };
  }
  const fee = feeBpsOf(process.env.DELORA_FUNDING_FEE);
  if ("refused" in fee) return { missing: [fee.refused] };
  return {
    config: {
      apiKey: required.DELORA_API_KEY!,
      integrator: required.DELORA_INTEGRATOR!,
      apiUrl: (process.env.DELORA_API_URL?.trim() || "https://api.delora.build").replace(/\/$/, ""),
      fee: fee.fee,
      feeBps: fee.bps,
      approvalSecret: required.ALLOCATION_APPROVAL_SECRET!,
      mainnetRpcUrl: required.MAINNET_RPC_URL!,
      maxAtoms: BigInt(required.FUNDING_MAX_ATOMS!),
      blockedCountries: process.env.ALLOCATION_BLOCKED_COUNTRIES,
    },
  };
}
