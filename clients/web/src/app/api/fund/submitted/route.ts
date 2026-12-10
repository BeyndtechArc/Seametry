import { NextRequest, NextResponse } from "next/server";
import { recordFundingSubmission } from "@/lib/activity";
import { openFundApproval } from "@/lib/fund/approval";
import { fundConfig } from "@/lib/fund/config";

// The source transaction hash the holder's EVM wallet answered with. The
// wallet sent it; Seametry relays nothing and only records what was sent,
// against a funding this server quoted.

export async function POST(request: NextRequest) {
  const configured = fundConfig();
  if ("missing" in configured) return NextResponse.json({ error: "This deployment is not configured for funding: " + configured.missing.join(", ") + " not set." }, { status: 503 });
  let body: { approval?: unknown; txHash?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected approval and txHash as JSON." }, { status: 400 });
  }
  if (typeof body.approval !== "string") return NextResponse.json({ error: "approval is the token the quote returned." }, { status: 400 });
  if (typeof body.txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(body.txHash)) return NextResponse.json({ error: "txHash is the 0x transaction hash the wallet returned." }, { status: 400 });
  const opened = openFundApproval(body.approval, configured.config.approvalSecret);
  if ("refused" in opened) return NextResponse.json({ error: opened.refused }, { status: 403 });
  recordFundingSubmission({ id: opened.terms.fundingId, source_tx_hash: body.txHash.toLowerCase(), submitted_at: new Date().toISOString() });
  return NextResponse.json({ recorded: true });
}
