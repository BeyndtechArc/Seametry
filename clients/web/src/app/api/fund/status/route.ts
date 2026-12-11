import { NextRequest, NextResponse } from "next/server";
import { recordFundingObservation } from "@/lib/activity";
import { formatAmount } from "@/lib/amount";
import { SOLANA_DEST } from "@/lib/chains/registry";
import { openFundApproval } from "@/lib/fund/approval";
import { fundConfig } from "@/lib/fund/config";
import { deloraStatus } from "@/lib/fund/delora";
import { destinationAtoms } from "@/lib/fund/destination";
import { fundingState } from "@/lib/fund/state";

// Where a sent funding stands. The Solana wallet's balance is read every
// time and alone says arrived; Delora is asked only when the browser says a
// check is due (fund/state.ts vendorCheckDue), and its word is kept as a
// hint beside the reading.

export async function POST(request: NextRequest) {
  const configured = fundConfig();
  if ("missing" in configured) return NextResponse.json({ error: "This deployment is not configured for funding: " + configured.missing.join(", ") + " not set." }, { status: 503 });
  const config = configured.config;
  let body: { approval?: unknown; txHash?: unknown; askVendor?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected approval and txHash as JSON." }, { status: 400 });
  }
  if (typeof body.approval !== "string") return NextResponse.json({ error: "approval is the token the quote returned." }, { status: 400 });
  if (typeof body.txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(body.txHash)) return NextResponse.json({ error: "txHash is the 0x transaction hash the wallet returned." }, { status: 400 });
  const opened = openFundApproval(body.approval, config.approvalSecret);
  if ("refused" in opened) return NextResponse.json({ error: opened.refused }, { status: 403 });
  const { terms } = opened;
  const dest = terms.destToken === SOLANA_DEST.sol.address ? SOLANA_DEST.sol : SOLANA_DEST.usdc;

  let current: bigint;
  try {
    current = await destinationAtoms(config.mainnetRpcUrl, terms.wallet, dest);
  } catch (error) {
    return NextResponse.json({ error: `The wallet's ${dest.symbol} balance could not be read: ${error instanceof Error ? error.message : String(error)}` }, { status: 502 });
  }
  const vendor = body.askVendor === true ? await deloraStatus(config, body.txHash.toLowerCase()) : undefined;
  const vendorStatus = vendor && "status" in vendor ? vendor.status : undefined;
  const state = fundingState({ baseline: BigInt(terms.baseline), current, minOut: BigInt(terms.minOut), vendorStatus });
  const observedAt = new Date().toISOString();
  if (state.state === "arrived" || vendorStatus) {
    recordFundingObservation({
      id: terms.fundingId, observed_at: observedAt,
      ...(vendorStatus ? { vendor_status: vendorStatus } : {}),
      ...(vendor && "destTxHash" in vendor && vendor.destTxHash ? { dest_tx_ref: vendor.destTxHash } : {}),
      ...(state.state === "arrived" ? { arrived: { atoms: state.arrived.toString(), scale: terms.outScale } } : {}),
    });
  }
  return NextResponse.json({
    state: state.state,
    observedAt,
    balance: formatAmount(current, dest.decimals),
    ...(state.state === "arrived" ? { arrived: state.arrived.toString() } : {}),
    ...("vendorStatus" in state && state.vendorStatus ? { vendorStatus: state.vendorStatus } : {}),
    ...(vendor && "pending" in vendor ? { vendorPending: vendor.pending } : {}),
  }, { headers: { "cache-control": "no-store" } });
}
