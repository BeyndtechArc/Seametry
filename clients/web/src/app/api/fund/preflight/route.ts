import { NextRequest, NextResponse } from "next/server";
import { calldataDigest, openFundApproval } from "@/lib/fund/approval";
import { fundConfig } from "@/lib/fund/config";
import { checkTransfer } from "@/lib/fund/sources";

// Whether the source chain would run a quoted transfer, asked just before the
// wallet signs it. Only a call this server quoted is checked, from the address
// it was quoted for, so the route is not an open relay to the chains' RPCs.

export async function POST(request: NextRequest) {
  const configured = fundConfig();
  if ("missing" in configured) return NextResponse.json({ error: "This deployment is not configured for funding: " + configured.missing.join(", ") + " not set." }, { status: 503 });
  let body: { approval?: unknown; call?: { to?: unknown; value?: unknown; data?: unknown } };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected approval and call as JSON." }, { status: 400 });
  }
  if (typeof body.approval !== "string") return NextResponse.json({ error: "approval is the token the quote returned." }, { status: 400 });
  const call = body.call;
  if (!call || typeof call.to !== "string" || typeof call.value !== "string" || typeof call.data !== "string") {
    return NextResponse.json({ error: "call is the quote's call: to, value and data as hex strings." }, { status: 400 });
  }
  const opened = openFundApproval(body.approval, configured.config.approvalSecret);
  if ("refused" in opened) return NextResponse.json({ error: opened.refused }, { status: 403 });
  const quoted = { to: call.to, value: call.value, data: call.data };
  if (calldataDigest(quoted) !== opened.terms.calldataSha256) return NextResponse.json({ error: "This call is not the one the quote's approval was signed for." }, { status: 403 });
  return NextResponse.json(await checkTransfer(opened.terms.sourceChain, opened.terms.sourceAddress, quoted), { headers: { "cache-control": "no-store" } });
}
