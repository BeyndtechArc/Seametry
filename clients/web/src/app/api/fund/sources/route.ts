import { NextRequest, NextResponse } from "next/server";
import { fundConfig } from "@/lib/fund/config";
import { isEvmAddress } from "@/lib/fund/evm";
import { readSourceHoldings } from "@/lib/fund/sources";

/** What the holder's EVM wallet holds on each chain the Fund step offers, for the source list. */
export async function GET(request: NextRequest) {
  if ("missing" in fundConfig()) return NextResponse.json({ error: "This deployment is not configured for funding, so it reads no source balances." }, { status: 503 });
  const address = request.nextUrl.searchParams.get("address");
  if (!address || !isEvmAddress(address)) return NextResponse.json({ error: `Expected ?address= the connected EVM wallet's 0x address, received ${address ?? "nothing"}.` }, { status: 400 });
  return NextResponse.json(await readSourceHoldings(address), { headers: { "cache-control": "no-store" } });
}
