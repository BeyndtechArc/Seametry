// What the Fund step tells the holder, from two sources of unequal weight.
// The destination wallet's balance is the chain's word and alone says
// "arrived"; Delora's tracking status is a hint that names a refund or a
// failure while nothing has arrived, and is never taken for an arrival
// (the same rule as server/internal/execution/settle.go).

export type FundingState =
  | { state: "arrived"; arrived: bigint }
  | { state: "arriving"; vendorStatus?: string; unrecognised?: true }
  | { state: "refund_pending" | "refunded" | "failed"; vendorStatus: string };

const KNOWN = new Set(["success", "recovered", "bridge_pending", "refund_pending", "refunded", "bridge_failed", "unknown"]);

export function fundingState({ baseline, current, minOut, vendorStatus }: { baseline: bigint; current: bigint; minOut: bigint; vendorStatus?: string }): FundingState {
  const rise = current - baseline;
  if (rise >= minOut && minOut > 0n) return { state: "arrived", arrived: rise };
  if (vendorStatus === "refund_pending" || vendorStatus === "refunded") return { state: vendorStatus, vendorStatus };
  if (vendorStatus === "bridge_failed") return { state: "failed", vendorStatus };
  if (vendorStatus !== undefined && !KNOWN.has(vendorStatus)) return { state: "arriving", vendorStatus, unrecognised: true };
  return vendorStatus === undefined ? { state: "arriving" } : { state: "arriving", vendorStatus };
}

/**
 * Whether to ask Delora again: its docs advise a first retry 30 seconds after
 * sending and backing off from there, and the key's 200 requests a minute
 * are shared by every holder.
 */
export function vendorCheckDue({ sentAt, lastCheckedAt, now }: { sentAt: number; lastCheckedAt?: number; now: number }): boolean {
  if (now - sentAt < 30_000) return false;
  return lastCheckedAt === undefined || now - lastCheckedAt >= 60_000;
}
