import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { currentDeployment, recordFunding } from "@/lib/activity";
import { requestCountry } from "@/lib/allocation/config";
import { countryGate, SIGNING_WINDOW_MS, SLIPPAGE_BPS } from "@/lib/allocation/rules";
import { formatAmount } from "@/lib/amount";
import { SOLANA_DEST, fundSource, pinProblems } from "@/lib/chains/registry";
import { calldataDigest, signFundApproval, type FundTerms } from "@/lib/fund/approval";
import { totalFundingCost } from "@/lib/fund/cost";
import { fundConfig } from "@/lib/fund/config";
import { deloraChains, deloraQuote } from "@/lib/fund/delora";
import { destinationAtoms } from "@/lib/fund/destination";
import { isEvmAddress } from "@/lib/fund/evm";
import { fundingReport } from "@/lib/fund/report";
import { firstAmount, sizeFunding } from "@/lib/fund/sizing";
import { validateEvmQuote, type DeloraQuote } from "@/lib/fund/validate";

// Quotes a Fund step transfer from an EVM wallet into the connected Solana
// wallet (docs/decisions/2026-12-10-fund-step-and-delora.md). Everything the
// browser may sign is checked against the pins first (fund/validate.ts), and
// the terms come back inside a token this server signed.

/**
 * The Fund step's signing window. Longer than a Solana leg's 30 seconds
 * because an ERC-20 source may need an approval confirmed before the
 * transfer is sent; the browser asks again when it lapses.
 */
const FUND_SIGNING_WINDOW_MS = 4 * SIGNING_WINDOW_MS;

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const configured = fundConfig();
  if ("missing" in configured) return refuse(503, "This deployment is not configured for funding: " + configured.missing.join(", ") + " not set.");
  const config = configured.config;
  const gate = countryGate(requestCountry(request.headers), config.blockedCountries);
  if (!gate.open) return refuse(451, gate.reason);

  let body: { wallet?: unknown; purpose?: unknown; sourceChain?: unknown; sourceToken?: unknown; sourceAddress?: unknown; targetAtoms?: unknown };
  try {
    body = await request.json();
  } catch {
    return refuse(400, "Expected wallet, purpose, sourceChain, sourceToken, sourceAddress and targetAtoms as JSON.");
  }
  const { wallet, purpose, sourceChain, sourceToken, sourceAddress, targetAtoms } = body;
  if (typeof wallet !== "string") return refuse(400, "wallet is the connected Solana wallet's address.");
  try {
    new PublicKey(wallet);
  } catch {
    return refuse(400, `wallet "${wallet}" is not a Solana address.`);
  }
  if (purpose !== "settlement" && purpose !== "gas") return refuse(400, "purpose is settlement (USDC to buy with) or gas (SOL for network fees).");
  if (typeof sourceAddress !== "string" || !isEvmAddress(sourceAddress)) return refuse(400, "sourceAddress is the connected EVM wallet's 0x address.");
  if (typeof targetAtoms !== "string" || !/^\d{1,30}$/.test(targetAtoms) || BigInt(targetAtoms) === 0n) return refuse(400, "targetAtoms is the amount to arrive, as a string of digits above zero.");
  const found = typeof sourceChain === "string" && typeof sourceToken === "string" ? fundSource(sourceChain, sourceToken) : undefined;
  if (!found) return refuse(400, "That chain and token are not a funding source this deployment offers.");
  const { chain, token } = found;
  const dest = purpose === "gas" ? SOLANA_DEST.sol : SOLANA_DEST.usdc;
  const target = BigInt(targetAtoms);

  try {
    const problems = pinProblems(await deloraChains(config)).filter((problem) => problem.startsWith(chain.name));
    if (problems.length > 0) {
      console.warn(`Fund step: ${problems.join(" ")}`);
      return refuse(503, `Funding from ${chain.name} is paused: its contract no longer matches the one Seametry reviewed.`);
    }
  } catch (error) {
    return refuse(502, `Delora's chain list could not be read, so no quote was made: ${error instanceof Error ? error.message : String(error)}`);
  }

  let baseline: bigint;
  try {
    baseline = await destinationAtoms(config.mainnetRpcUrl, wallet, dest);
  } catch (error) {
    return refuse(502, `The wallet's ${dest.symbol} balance could not be read, so no quote was made: ${error instanceof Error ? error.message : String(error)}`);
  }

  let feeSkipped = false;
  const sized = await sizeFunding<{ minOut: bigint; quote: DeloraQuote }>({
    target,
    first: firstAmount({ target, destDecimals: dest.decimals, sourceDecimals: token.decimals, stable: purpose === "settlement" }),
    cap: config.maxAtoms,
    describe: (atoms) => `${formatAmount(atoms, token.decimals)} ${token.symbol}`,
    quote: async (amount) => {
      const quote = await deloraQuote(config, {
        sender: sourceAddress, receiver: wallet, originChainId: chain.deloraChainId, destinationChainId: SOLANA_DEST.deloraChainId,
        originCurrency: token.address, destinationCurrency: dest.address, amount, slippage: (SLIPPAGE_BPS / 10_000).toString(),
      });
      if ("refused" in quote) return quote;
      const checked = validateEvmQuote(quote, { source: chain, token, sender: sourceAddress, receiver: wallet, dest, amount, floor: 1n, slippageBps: SLIPPAGE_BPS });
      if ("refused" in checked) {
        console.warn(`Fund step quote refused: ${checked.refused}`);
        return { refused: `Delora's quote did not pass Seametry's checks, so nothing was offered to sign. ${checked.refused}` };
      }
      feeSkipped = checked.feeSkipped;
      return { minOut: BigInt(quote.minOutputAmount), quote };
    },
  });
  if ("refused" in sized) return refuse(422, sized.refused);
  const { quote } = sized.quote;
  if (feeSkipped) console.warn(`Fund step: Delora skipped the integrator fee for ${config.integrator}; its fee wallet is not configured.`);

  const quotedAt = new Date();
  const terms: FundTerms = {
    purpose, fundingId: randomUUID(), wallet, sourceChain: chain.key, sourceAddress: sourceAddress.toLowerCase(), sourceToken: token.address.toLowerCase(),
    destToken: dest.address, amount: sized.amount.toString(), minOut: quote.minOutputAmount, outScale: dest.decimals, adapter: quote.adapter,
    calldataSha256: calldataDigest(quote.calldata), integratorFeeBps: config.feeBps, baseline: baseline.toString(),
    expiresAt: new Date(quotedAt.getTime() + FUND_SIGNING_WINDOW_MS).toISOString(),
  };
  recordFunding(fundingReport({ terms, quote, inScale: token.decimals, deployment: currentDeployment, quotedAt }));
  return NextResponse.json({
    fundingId: terms.fundingId,
    approval: signFundApproval(terms, config.approvalSecret),
    expiresAt: terms.expiresAt,
    purpose,
    source: { chain: chain.key, name: chain.name, evmChainId: chain.evmChainId, explorerTx: chain.explorerTx, token, address: sourceAddress },
    dest: { ...dest, wallet },
    amount: terms.amount,
    expectedOut: quote.outputAmount,
    minOut: quote.minOutputAmount,
    adapter: quote.adapter,
    estimatedTimeSec: quote.estimatedTimeSec,
    feeBps: config.feeBps,
    // Display only: the one Fees line. The recorded integrator fee stays feeBps.
    cost: totalFundingCost({ sent: terms.amount, source: { symbol: token.symbol, decimals: token.decimals }, dest: { symbol: dest.symbol, decimals: dest.decimals }, quote: quote as unknown as Record<string, unknown> }),
    spender: chain.diamond,
    call: quote.calldata,
    bridgeScan: quote.bridgeScan?.urlTemplate,
  }, { headers: { "cache-control": "no-store" } });
}
