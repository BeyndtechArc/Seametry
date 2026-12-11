import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { CHAINS, FUND_SOURCES, SOLANA_DEST, fundSource, pinProblems } from "../src/lib/chains/registry";
import { feeSkipped, parseQuote, validateEvmQuote, type DeloraQuote, type QuoteAsk } from "../src/lib/fund/validate";
import { calldataDigest, fundApprovalExpired, openFundApproval, signFundApproval, type FundTerms } from "../src/lib/fund/approval";
import { firstAmount, grossUp, sizeFunding } from "../src/lib/fund/sizing";
import { fundingState, vendorCheckDue } from "../src/lib/fund/state";
import { encodeAllowance, encodeApprove, hexQuantity } from "../src/lib/fund/evm";
import { feeBpsOf } from "../src/lib/fund/fee";
import { arrivalTarget, sendAmount } from "../src/lib/fund/arrival";
import { formatPercentHundredths, totalFundingCost } from "../src/lib/fund/cost";

// Pure rules only: no build, no wallet, no network. Every quote here is a
// real Delora response captured from the public API with no key
// (shared/fixtures/delora/capture.mjs), never one written by hand.

type Captured = { request: string; status: number; body: unknown };
const captured = (name: string): Captured => JSON.parse(readFileSync(`../../shared/fixtures/delora/${name}.json`, "utf8"));
const RECEIVER = "4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d";
const SENDER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

function quoteOf(name: string): DeloraQuote {
  const parsed = parseQuote(captured(name).body);
  if ("refused" in parsed) throw new Error(parsed.refused);
  return parsed;
}

function askFor(name: string, overrides: Partial<QuoteAsk> = {}): QuoteAsk {
  const request = new URL(captured(name).request).searchParams;
  const chain = FUND_SOURCES.find((source) => source.deloraChainId === Number(request.get("originChainId")))!;
  const found = fundSource(chain.key, request.get("originCurrency")!)!;
  return {
    source: found.chain,
    token: found.token,
    sender: SENDER,
    receiver: RECEIVER,
    dest: request.get("destinationCurrency") === SOLANA_DEST.sol.address ? SOLANA_DEST.sol : SOLANA_DEST.usdc,
    amount: BigInt(request.get("amount")!),
    floor: 1n,
    slippageBps: 50,
    ...overrides,
  };
}

/** The fields a test changes in a captured body, to prove the check that reads each one. */
type Editable = {
  calldata: { to: string; value: string; data: string };
  executionRoute: { originChainId: number; destinationChainId: number; originCurrency: string; destinationCurrency: string };
  approvalAddress: string;
  adapter: string;
  inputAmount: string;
  outputAmount: string;
  minOutputAmount: string | number;
};

function withBody(name: string, change: (body: Editable) => void): DeloraQuote {
  const body = structuredClone(captured(name).body) as Editable;
  change(body);
  const parsed = parseQuote(body);
  if ("refused" in parsed) throw new Error(parsed.refused);
  return parsed;
}

test("every captured EVM quote passes validation as it arrived", () => {
  for (const name of ["base-usdc-to-solana-usdc", "base-usdc-to-solana-sol", "base-usdt-to-solana-usdc", "arbitrum-usdc-to-solana-usdc",
    "ethereum-usdc-to-solana-usdc", "optimism-usdc-to-solana-usdc", "polygon-usdc-to-solana-usdc", "base-usdc-to-solana-usdc-fee-skipped"]) {
    const result = validateEvmQuote(quoteOf(name), askFor(name));
    expect(result, name).not.toHaveProperty("refused");
  }
});

test("a quote whose call goes anywhere but the pinned Diamond is refused", () => {
  const quote = withBody("base-usdc-to-solana-usdc", (body) => { body.calldata.to = "0x0000000000000000000000000000000000000bad"; });
  expect(validateEvmQuote(quote, askFor("base-usdc-to-solana-usdc"))).toEqual({ refused: expect.stringContaining("Diamond") });
});

test("a quote asking approval for any spender but the pinned Diamond is refused", () => {
  const quote = withBody("base-usdc-to-solana-usdc", (body) => { body.approvalAddress = "0x0000000000000000000000000000000000000bad"; });
  expect(validateEvmQuote(quote, askFor("base-usdc-to-solana-usdc"))).toEqual({ refused: expect.stringContaining("approval") });
});

test("a quote delivering to any wallet but the connected one is refused", () => {
  const quote = quoteOf("base-usdc-to-solana-usdc");
  const ask = askFor("base-usdc-to-solana-usdc", { receiver: "FFyrQgpU4BQ2FLesy6t5MmPUDimPj2ghwChTMrLBN5DM" });
  expect(validateEvmQuote(quote, ask)).toEqual({ refused: expect.stringContaining("receiver") });
});

test("a quote for other tokens or other chains than asked is refused", () => {
  const name = "base-usdc-to-solana-usdc";
  const tokens = withBody(name, (body) => { body.executionRoute.destinationCurrency = SOLANA_DEST.sol.address; });
  expect(validateEvmQuote(tokens, askFor(name))).toEqual({ refused: expect.stringContaining("destination token") });
  const source = withBody(name, (body) => { body.executionRoute.originCurrency = "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2"; });
  expect(validateEvmQuote(source, askFor(name))).toEqual({ refused: expect.stringContaining("source token") });
  const origin = withBody(name, (body) => { body.executionRoute.originChainId = 42161; });
  expect(validateEvmQuote(origin, askFor(name))).toEqual({ refused: expect.stringContaining("chain") });
  const destination = withBody(name, (body) => { body.executionRoute.destinationChainId = 8453; });
  expect(validateEvmQuote(destination, askFor(name))).toEqual({ refused: expect.stringContaining("chain") });
});

test("a quote sending native value with an ERC-20 source is refused", () => {
  const quote = withBody("base-usdc-to-solana-usdc", (body) => { body.calldata.value = "0x1"; });
  expect(validateEvmQuote(quote, askFor("base-usdc-to-solana-usdc"))).toEqual({ refused: expect.stringContaining("value") });
});

test("a quote whose minimum is below the floor the purchase needs is refused", () => {
  const name = "base-usdc-to-solana-usdc";
  const min = BigInt(quoteOf(name).minOutputAmount);
  expect(validateEvmQuote(quoteOf(name), askFor(name, { floor: min }))).not.toHaveProperty("refused");
  expect(validateEvmQuote(quoteOf(name), askFor(name, { floor: min + 1n }))).toEqual({ refused: expect.stringContaining("at least") });
});

test("a quote whose slippage is wider than the ceiling is refused", () => {
  const name = "base-usdc-to-solana-usdc";
  const quote = withBody(name, (body) => { body.minOutputAmount = (BigInt(body.outputAmount) * 9_900n / 10_000n).toString(); });
  expect(validateEvmQuote(quote, askFor(name))).toEqual({ refused: expect.stringContaining("slippage") });
});

test("a quote calling a function outside the captured selectors, or naming another adapter's, is refused", () => {
  const name = "base-usdc-to-solana-usdc";
  const selector = withBody(name, (body) => { body.calldata.data = "0x095ea7b3" + body.calldata.data.slice(10); });
  expect(validateEvmQuote(selector, askFor(name))).toEqual({ refused: expect.stringContaining("function") });
  const adapter = withBody(name, (body) => { body.adapter = "MAYAN_SWIFT"; });
  expect(validateEvmQuote(adapter, askFor(name))).toEqual({ refused: expect.stringContaining("function") });
});

test("a quote whose call data does not carry the amount asked, or spends more than it, is refused", () => {
  const name = "base-usdc-to-solana-usdc";
  expect(validateEvmQuote(quoteOf(name), askFor(name, { amount: 25_000_001n }))).toEqual({ refused: expect.stringContaining("amount") });
  const over = withBody(name, (body) => { body.inputAmount = "25000001"; });
  expect(validateEvmQuote(over, askFor(name))).toEqual({ refused: expect.stringContaining("amount") });
});

test("a response missing what a quote must carry is refused before validation", () => {
  expect(parseQuote({ outputAmount: "1" })).toHaveProperty("refused");
  expect(parseQuote(captured("no-route").body)).toHaveProperty("refused");
  const body = structuredClone(captured("base-usdc-to-solana-usdc").body) as Editable;
  body.minOutputAmount = 24752099;
  expect(parseQuote(body)).toHaveProperty("refused");
});

test("the real fee-skipped warning is recognised, and a quote without it is not flagged", () => {
  expect(feeSkipped(quoteOf("base-usdc-to-solana-usdc-fee-skipped"))).toBe(true);
  expect(feeSkipped(quoteOf("base-usdc-to-solana-usdc"))).toBe(false);
});

test("the registry pins each enabled source's Diamond to what Delora's chain list says", () => {
  expect(pinProblems(captured("chains").body)).toEqual([]);
  const changed = structuredClone(captured("chains").body) as { chains: { id: number; DeloraDiamond?: string }[] };
  changed.chains.find((chain) => chain.id === 8453)!.DeloraDiamond = "0x0000000000000000000000000000000000000bad";
  expect(pinProblems(changed)).toEqual([expect.stringContaining("Base")]);
  expect(pinProblems({ chains: [] }).length).toBe(FUND_SOURCES.length);
});

test("only enabled EVM sources fund, Robinhood Chain is listed but off, and Solana is a destination only", () => {
  expect(FUND_SOURCES.map((source) => source.key).sort()).toEqual(["arbitrum", "base", "ethereum", "optimism", "polygon"]);
  expect(CHAINS.robinhood.fundFrom).toBe(false);
  expect(CHAINS.solana.fundInto).toBe(true);
  expect(CHAINS.solana.fundFrom).toBe(false);
  expect(fundSource("base", "0x833589FCD6EDB6E08F4C7C32D4F71B54BDA02913")?.token.symbol).toBe("USDC");
  expect(fundSource("robinhood", "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168")).toBeUndefined();
  expect(fundSource("base", "0x0000000000000000000000000000000000000000")).toBeUndefined();
});

const terms: FundTerms = {
  purpose: "settlement", fundingId: "7b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a7b", wallet: RECEIVER, sourceChain: "base",
  sourceAddress: SENDER.toLowerCase(), sourceToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", destToken: SOLANA_DEST.usdc.address,
  amount: "25000000", minOut: "24752099", outScale: 6, adapter: "RELAY", calldataSha256: "ab".repeat(32), integratorFeeBps: 5,
  baseline: "1000000", expiresAt: "2026-12-10T09:00:30.000Z",
};
const secret = "fixture-only-not-a-production-secret-00000000";

test("a fund approval opens only with the secret that signed it, unchanged", () => {
  const token = signFundApproval(terms, secret);
  expect(token.startsWith("fund1.")).toBe(true);
  expect(openFundApproval(token, secret)).toEqual({ terms });
  expect(openFundApproval(token, secret + "x")).toHaveProperty("refused");
  const [prefix, body, mac] = token.split(".");
  const altered = Buffer.from(Buffer.from(body, "base64url").toString().replace("25000000", "99000000")).toString("base64url");
  expect(openFundApproval(`${prefix}.${altered}.${mac}`, secret)).toHaveProperty("refused");
  expect(fundApprovalExpired(terms, new Date("2026-12-10T09:00:30.000Z"))).toBe(false);
  expect(fundApprovalExpired(terms, new Date("2026-12-10T09:00:30.001Z"))).toBe(true);
});

test("an allocation approval is not a fund approval, and the reverse", async () => {
  const { signApproval, openApproval } = await import("../src/lib/allocation/approval");
  const allocation = signApproval({ direction: "buy", wallet: RECEIVER, mint: RECEIVER, inputDigest: "d", policyVersion: "p", inAtoms: "1", outAtoms: "1", floorAtoms: "1", messageSha256: "m", expiresAt: "2099-01-01T00:00:00Z" }, secret);
  expect(openFundApproval(allocation, secret)).toHaveProperty("refused");
  expect(openFundApproval("fund1." + allocation, secret)).toHaveProperty("refused");
  expect(openApproval(signFundApproval(terms, secret), secret, new Date("2026-12-10T09:00:00Z"))).toHaveProperty("refused");
});

test("the calldata digest binds the target, the value and every byte of data, whatever their case", () => {
  const call = { to: "0x12B797D9d7947c4cb97e87178182835e31530597", value: "0x00", data: "0xA3443FAA00" };
  expect(calldataDigest(call)).toBe(calldataDigest({ ...call, to: call.to.toLowerCase(), data: call.data.toLowerCase() }));
  expect(calldataDigest(call)).not.toBe(calldataDigest({ ...call, data: "0xa3443faa01" }));
  expect(calldataDigest(call)).not.toBe(calldataDigest({ ...call, value: "0x01" }));
});

test("sizing grosses the amount up until the quote's minimum covers the target, within the cap", async () => {
  expect(grossUp(25_000_000n, 25_000_000n, 24_752_099n)).toBe(25_250_384n);
  expect(firstAmount({ target: 25_000_000n, destDecimals: 6, sourceDecimals: 6, stable: true })).toBe(25_000_000n);
  expect(firstAmount({ target: 1n, destDecimals: 6, sourceDecimals: 18, stable: true })).toBe(1_000_000_000_000n);
  expect(firstAmount({ target: 5_000_000n, destDecimals: 9, sourceDecimals: 6, stable: false })).toBe(1_000_000n);
  // A route that keeps 99% of the input, as the captured Base quote keeps about that.
  const asked: bigint[] = [];
  const route = async (amount: bigint) => { asked.push(amount); return { minOut: amount * 99n / 100n }; };
  const sized = await sizeFunding({ target: 25_000_000n, first: 25_000_000n, cap: 100_000_000n, quote: route });
  expect(sized).toMatchObject({ amount: 25_252_526n });
  expect(asked).toEqual([25_000_000n, 25_252_526n]);
  expect(await sizeFunding({ target: 25_000_000n, first: 25_000_000n, cap: 25_100_000n, quote: route })).toEqual({ refused: expect.stringContaining("cap") });
  const short = async () => ({ minOut: 1n });
  expect(await sizeFunding({ target: 25_000_000n, first: 25_000_000n, cap: 10n ** 30n, quote: short })).toEqual({ refused: expect.stringContaining("3 quotes") });
  const refusing = async () => ({ refused: "No route." });
  expect(await sizeFunding({ target: 1n, first: 1n, cap: 10n, quote: refusing })).toEqual({ refused: "No route." });
});

test("a funding is arrived only when the wallet's own balance rose by the minimum, whatever Delora says", () => {
  expect(fundingState({ baseline: 1_000_000n, current: 25_700_000n, minOut: 24_752_099n, vendorStatus: "success" })).toEqual({ state: "arriving", vendorStatus: "success" });
  expect(fundingState({ baseline: 1_000_000n, current: 25_752_099n, minOut: 24_752_099n })).toEqual({ state: "arrived", arrived: 24_752_099n });
  expect(fundingState({ baseline: 1_000_000n, current: 25_752_099n, minOut: 24_752_099n, vendorStatus: "bridge_failed" })).toEqual({ state: "arrived", arrived: 24_752_099n });
  expect(fundingState({ baseline: 1_000_000n, current: 1_000_000n, minOut: 1n, vendorStatus: "refund_pending" })).toEqual({ state: "refund_pending", vendorStatus: "refund_pending" });
  expect(fundingState({ baseline: 1_000_000n, current: 1_000_000n, minOut: 1n, vendorStatus: "refunded" })).toEqual({ state: "refunded", vendorStatus: "refunded" });
  expect(fundingState({ baseline: 1_000_000n, current: 1_000_000n, minOut: 1n, vendorStatus: "bridge_failed" })).toEqual({ state: "failed", vendorStatus: "bridge_failed" });
  expect(fundingState({ baseline: 1_000_000n, current: 0n, minOut: 1n, vendorStatus: "teleported" })).toEqual({ state: "arriving", vendorStatus: "teleported", unrecognised: true });
});

test("Delora is asked first 30 seconds after sending, then at most once a minute", () => {
  const sent = 1_000_000;
  expect(vendorCheckDue({ sentAt: sent, now: sent + 29_999 })).toBe(false);
  expect(vendorCheckDue({ sentAt: sent, now: sent + 30_000 })).toBe(true);
  expect(vendorCheckDue({ sentAt: sent, lastCheckedAt: sent + 30_000, now: sent + 89_999 })).toBe(false);
  expect(vendorCheckDue({ sentAt: sent, lastCheckedAt: sent + 30_000, now: sent + 90_000 })).toBe(true);
});

test("approve and allowance are encoded as the ERC-20 ABI lays them out", () => {
  const diamond = "0x12B797D9d7947c4cb97e87178182835e31530597";
  expect(encodeApprove(diamond, 25_000_000n)).toBe("0x095ea7b3" + "000000000000000000000000" + diamond.slice(2).toLowerCase() + (25_000_000n).toString(16).padStart(64, "0"));
  expect(encodeAllowance(SENDER, diamond)).toBe("0xdd62ed3e" + "000000000000000000000000" + SENDER.slice(2).toLowerCase() + "000000000000000000000000" + diamond.slice(2).toLowerCase());
  expect(() => encodeApprove("0x1234", 1n)).toThrow();
  expect(hexQuantity(8453)).toBe("0x2105");
});

test("the funding fee is read as whole basis points, 0.1% by default, and refuses what is not", () => {
  expect(feeBpsOf(undefined)).toEqual({ fee: "0.001", bps: 10 });
  expect(feeBpsOf("")).toEqual({ fee: "0.001", bps: 10 });
  expect(feeBpsOf("0.0005")).toEqual({ fee: "0.0005", bps: 5 });
  expect(feeBpsOf("0.001")).toEqual({ fee: "0.001", bps: 10 });
  expect(feeBpsOf("0")).toEqual({ fee: "0", bps: 0 });
  expect(feeBpsOf("0.00055")).toHaveProperty("refused");
  expect(feeBpsOf("0.2")).toHaveProperty("refused");
  expect(feeBpsOf("5%")).toHaveProperty("refused");
});

test("a typed amount to arrive becomes atoms of the asset's scale, and what is not an amount is refused", () => {
  expect(arrivalTarget("25", "USDC")).toEqual({ atoms: "25000000" });
  expect(arrivalTarget("1,250.5", "USDC")).toEqual({ atoms: "1250500000" });
  expect(arrivalTarget("0.005", "SOL")).toEqual({ atoms: "5000000" });
  expect(arrivalTarget("", "USDC")).toEqual({ refused: "Type how much USDC should arrive." });
  expect(arrivalTarget("0", "SOL")).toEqual({ refused: "The amount to arrive must be more than zero." });
  expect(arrivalTarget("abc", "USDC")).toHaveProperty("refused");
  expect(arrivalTarget("0.0000001", "USDC")).toEqual({ refused: 'This asset carries 6 decimal places; "0.0000001" has 7.' });
});

test("an amount to send is read in the source token's own decimals, and nothing or zero is refused before any quote", () => {
  const usdt = { symbol: "USDT", decimals: 6 };
  expect(sendAmount("12.5", usdt)).toEqual({ atoms: "12500000" });
  expect(sendAmount("", usdt)).toEqual({ refused: "Type how much USDT to send." });
  expect(sendAmount("0", usdt)).toEqual({ refused: "The amount to send must be more than zero." });
  expect(sendAmount("0.0000001", usdt)).toEqual({ refused: 'This asset carries 6 decimal places; "0.0000001" has 7.' });
});

const capturedBody = (name: string) => captured(name).body as Record<string, unknown>;
const capturedSent = (name: string) => new URL((captured(name) as { request: string }).request).searchParams.get("amount")!;

test("USDC to USDC: the Fees line is what is sent minus the expected output, in USDC, as a percentage of what is sent", () => {
  // Captured Base quote: 25 USDC sent, 24.876481 USDC expected.
  expect(totalFundingCost({
    sent: capturedSent("base-usdc-to-solana-usdc"), source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "USDC", decimals: 6 },
    quote: capturedBody("base-usdc-to-solana-usdc"),
  })).toEqual({ basis: "difference", atoms: "123519", scale: 6, symbol: "USDC", percentHundredths: "49" });
});

test("USDT to USDC: both sides are valued with Delora's USD prices and the cost is shown in USDC", () => {
  // 25 USDT at 0.9996899531043734 is 24.992248827609335 USD; 24.845981 USDC at
  // 0.9998824762677729 is 24.843061325420333 USD; the difference, 0.149187502189002 USD,
  // is 0.149205 USDC at the destination price.
  expect(totalFundingCost({
    sent: capturedSent("base-usdt-to-solana-usdc"), source: { symbol: "USDT", decimals: 6 }, dest: { symbol: "USDC", decimals: 6 },
    quote: capturedBody("base-usdt-to-solana-usdc"),
  })).toEqual({ basis: "usd", atoms: "149205", scale: 6, symbol: "USDC", percentHundredths: "60" });
});

test("USDC to SOL for fees: the cost is valued in USD and shown in the USDC sent", () => {
  // 2 USDC at 0.9998798271999999 is 1.9997596543999998 USD; 0.033102886 SOL at
  // 60.01330095871799 is 1.9866134591365685 USD; the difference is 0.0131461952634313 USD,
  // 0.013148 USDC at the source price, 0.6574% of the input.
  expect(totalFundingCost({
    sent: capturedSent("base-usdc-to-solana-sol"), source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "SOL", decimals: 9 },
    quote: capturedBody("base-usdc-to-solana-sol"),
  })).toEqual({ basis: "usd", atoms: "13148", scale: 6, symbol: "USDC", percentHundredths: "66" });
});

test("different tokens with no USD prices: the fee lines Delora counts in its total are summed in USD", () => {
  // Ethereum capture without its usd block: gas 0.042773 + relayer 0.083432 = 0.126205 USD,
  // Delora's own totalUsd; relayerGas and relayerService are marked not included.
  const quote = { ...capturedBody("ethereum-usdc-to-solana-usdc") };
  delete quote.usd;
  expect(totalFundingCost({ sent: "25000000", source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "SOL", decimals: 9 }, quote }))
    .toEqual({ basis: "fee-lines", atoms: "126205", scale: 6, symbol: "USDC", percentHundredths: undefined });
});

test("no USD prices and no fee lines leaves the Fees line unstated rather than guessed", () => {
  const quote = { ...capturedBody("base-usdc-to-solana-sol") };
  delete quote.usd;
  expect(totalFundingCost({ sent: "2000000", source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "SOL", decimals: 9 }, quote }))
    .toEqual({ basis: "unknown" });
});

test("rounding is half up for the amount and the percentage, and an output worth more than the input reads as no cost", () => {
  // 1 USDC sent, expected 0.999995 USDC: 5 atoms, 0.0005%, which rounds to 0.00%.
  expect(totalFundingCost({ sent: "1000000", source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "USDC", decimals: 6 }, quote: { outputAmount: "999995" } }))
    .toEqual({ basis: "difference", atoms: "5", scale: 6, symbol: "USDC", percentHundredths: "0" });
  // 0.005% rounds half up to 0.01%.
  expect(totalFundingCost({ sent: "1000000", source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "USDC", decimals: 6 }, quote: { outputAmount: "999950" } }))
    .toMatchObject({ percentHundredths: "1" });
  expect(totalFundingCost({ sent: "1000000", source: { symbol: "USDC", decimals: 6 }, dest: { symbol: "USDC", decimals: 6 }, quote: { outputAmount: "1000010" } }))
    .toEqual({ basis: "difference", atoms: "0", scale: 6, symbol: "USDC", percentHundredths: "0" });
});

test("the percentage is written with two decimals from hundredths, without floats", () => {
  expect(formatPercentHundredths("0")).toBe("0.00%");
  expect(formatPercentHundredths("49")).toBe("0.49%");
  expect(formatPercentHundredths("1234")).toBe("12.34%");
});
