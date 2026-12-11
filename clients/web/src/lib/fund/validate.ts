import type { FundSource, FundToken } from "@/lib/chains/registry";

// Every Delora quote is checked here before anything signable reaches the
// holder's wallet (docs/decisions/2026-12-10-fund-step-and-delora.md). The
// shape is parsed rather than trusted, and each refusal names the field and
// what was expected, so a changed upstream payload stops the Fund step
// instead of reaching a signature.

export type DeloraWarning = { code: string; message: string };

export type DeloraQuote = {
  inputAmount: string;
  outputAmount: string;
  minOutputAmount: string;
  adapter: string;
  estimatedTimeSec?: number;
  executionRoute: {
    originChainId: number;
    destinationChainId: number;
    originCurrency: string;
    destinationCurrency: string;
    senderAddress: string;
    receiverAddress: string;
  };
  calldata: { to: string; value: string; data: string };
  approvalAddress: string;
  warnings: DeloraWarning[];
  bridgeScan?: { urlTemplate?: string };
  /** Delora's USD prices and fee lines, kept as sent, read only for the Fees line (fund/cost.ts). */
  usd?: unknown;
  fees?: unknown;
};

export type QuoteAsk = {
  source: FundSource;
  token: FundToken;
  /** The EVM address the holder's source wallet reported. */
  sender: string;
  /** The connected Solana wallet, the only destination accepted. */
  receiver: string;
  dest: FundToken;
  amount: bigint;
  /** The least the purchase needs to arrive, in destination atoms. */
  floor: bigint;
  slippageBps: number;
};

/**
 * The function each adapter's call may start with, from every captured quote
 * (shared/fixtures/delora). A selector not listed, or one listed for another
 * adapter, is refused until a fresh capture shows it.
 */
export const ADAPTER_SELECTORS: Record<string, string> = {
  RELAY: "0xa3443faa",
  MAYAN_SWIFT: "0x30c48952",
};

const ATOMS = /^\d{1,40}$/;
const HEX = /^0x[0-9a-fA-F]*$/;

export function parseQuote(body: unknown): DeloraQuote | { refused: string } {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return { refused: "Delora's answer is not a JSON object." };
  if (typeof b.code === "string" && b.inputAmount === undefined) return { refused: `Delora answered ${b.code}: ${String(b.message ?? "no message")}` };
  for (const field of ["inputAmount", "outputAmount", "minOutputAmount"] as const) {
    if (typeof b[field] !== "string" || !ATOMS.test(b[field] as string)) return { refused: `Delora's ${field} is not a string of digits.` };
  }
  if (typeof b.adapter !== "string" || !b.adapter) return { refused: "Delora's quote names no adapter." };
  const route = b.executionRoute as Record<string, unknown> | undefined;
  if (!route || typeof route.originChainId !== "number" || typeof route.destinationChainId !== "number" ||
      typeof route.originCurrency !== "string" || typeof route.destinationCurrency !== "string" ||
      typeof route.senderAddress !== "string" || typeof route.receiverAddress !== "string") {
    return { refused: "Delora's executionRoute lacks a chain, token, sender or receiver." };
  }
  const call = b.calldata as Record<string, unknown> | undefined;
  if (!call || typeof call.to !== "string" || typeof call.value !== "string" || typeof call.data !== "string" ||
      !HEX.test(call.value) || !HEX.test(call.data) || call.data.length < 10) {
    return { refused: "Delora's calldata is not a to, value and data in hex." };
  }
  if (typeof b.approvalAddress !== "string") return { refused: "Delora's quote names no approval address." };
  const warnings = Array.isArray(b.warnings) ? b.warnings : [];
  if (!warnings.every((w) => w && typeof w.code === "string" && typeof w.message === "string")) return { refused: "Delora's warnings are not codes with messages." };
  const scan = b.bridgeScan as { urlTemplate?: unknown } | undefined;
  return {
    inputAmount: b.inputAmount as string,
    outputAmount: b.outputAmount as string,
    minOutputAmount: b.minOutputAmount as string,
    adapter: b.adapter,
    estimatedTimeSec: typeof b.estimatedTimeSec === "number" ? b.estimatedTimeSec : undefined,
    executionRoute: route as DeloraQuote["executionRoute"],
    calldata: { to: call.to, value: call.value, data: call.data },
    approvalAddress: b.approvalAddress,
    warnings: warnings.map((w: DeloraWarning) => ({ code: w.code, message: w.message })),
    bridgeScan: typeof scan?.urlTemplate === "string" ? { urlTemplate: scan.urlTemplate } : undefined,
  };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Delora's word that the integrator fee was not charged, for an alert, never a refusal. */
export function feeSkipped(quote: DeloraQuote): boolean {
  return quote.warnings.some((warning) => /^INTEGRATOR_[A-Z_]*FEE_SKIPPED$/.test(warning.code));
}

export function validateEvmQuote(quote: DeloraQuote, ask: QuoteAsk): { refused: string } | { feeSkipped: boolean } {
  const { source } = ask;
  const route = quote.executionRoute;
  if (!same(quote.calldata.to, source.diamond)) return { refused: `The quote calls ${quote.calldata.to}, not ${source.name}'s pinned Delora Diamond ${source.diamond}.` };
  if (!same(quote.approvalAddress, source.diamond)) return { refused: `The quote asks approval for ${quote.approvalAddress}, not ${source.name}'s pinned Delora Diamond.` };
  if (BigInt(quote.calldata.value === "0x" ? "0x0" : quote.calldata.value) !== 0n) return { refused: `The quote sends native value ${quote.calldata.value} with a ${ask.token.symbol} source, which needs none.` };
  const selector = quote.calldata.data.slice(0, 10).toLowerCase();
  if (ADAPTER_SELECTORS[quote.adapter] !== selector) return { refused: `The quote's call starts with function ${selector} for adapter ${quote.adapter}, which no captured quote has shown.` };
  if (route.originChainId !== source.deloraChainId || route.destinationChainId !== 1000000001) {
    return { refused: `The quote routes chain ${route.originChainId} to ${route.destinationChainId}, not ${source.name} to Solana.` };
  }
  if (!same(route.originCurrency, ask.token.address)) return { refused: `The quote's source token is ${route.originCurrency}, not ${ask.token.symbol} ${ask.token.address}.` };
  if (route.destinationCurrency !== ask.dest.address) return { refused: `The quote's destination token is ${route.destinationCurrency}, not ${ask.dest.symbol}.` };
  if (!same(route.senderAddress, ask.sender)) return { refused: `The quote's sender is ${route.senderAddress}, not the connected source wallet.` };
  if (route.receiverAddress !== ask.receiver) return { refused: `The quote's receiver is ${route.receiverAddress}, not the connected Solana wallet ${ask.receiver}.` };
  const input = BigInt(quote.inputAmount);
  if (input > ask.amount) return { refused: `The quote spends ${quote.inputAmount} atoms, more than the amount asked, ${ask.amount.toString()}.` };
  if (!quote.calldata.data.toLowerCase().includes(ask.amount.toString(16).padStart(64, "0"))) {
    return { refused: `The quote's call data does not carry the amount asked, ${ask.amount.toString()} atoms.` };
  }
  const out = BigInt(quote.outputAmount);
  const min = BigInt(quote.minOutputAmount);
  if (min > out) return { refused: "The quote's minimum output is above its expected output." };
  // Delora rounds the minimum down (the captured Arbitrum quote sits 0.26
  // atoms past an exact 50 bps), so one atom past the ceiling is rounding.
  const allowed = (out * BigInt(ask.slippageBps) + 9_999n) / 10_000n + 1n;
  if (out - min > allowed) {
    return { refused: `The quote allows ${((out - min) * 10_000n / (out === 0n ? 1n : out)).toString()} bps of slippage; the ceiling is ${ask.slippageBps}.` };
  }
  if (min < ask.floor) return { refused: `The quote promises at least ${quote.minOutputAmount} atoms; the purchase needs at least ${ask.floor.toString()}.` };
  return { feeSkipped: feeSkipped(quote) };
}
