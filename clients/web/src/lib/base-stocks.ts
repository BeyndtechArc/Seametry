import "server-only";

// Coinbase's tokenized stocks on Base, read straight from Base mainnet: what
// the B20 standard lets their issuer do to a holder, and what of it is in
// force at one block. B20 (docs.base.org/specifications/b20) gives the issuer
// seizure, a pause per feature, transfer policies from a registry, a display
// multiplier with no built-in timelock and rewritable metadata. Nothing here
// is a price; every figure is a contract's own answer at the block named.

/**
 * The verified list at base.org/assets, read 12 December 2026, which says to
 * treat any token not on it with caution. The list is copied, not fetched,
 * so a token added there appears here only when this list is updated.
 */
export const BASE_STOCKS = [
  { symbol: "NVDAc", company: "NVIDIA", address: "0xb20000000000000000000078ee7ce2fE4908108C" },
  { symbol: "METAc", company: "Meta Platforms", address: "0xb2000000000000000000008bC8786B856E61707C" },
  { symbol: "AAPLc", company: "Apple", address: "0xb200000000000000000000C2e324d24d7eEcd1fb" },
  { symbol: "GOOGLc", company: "Alphabet", address: "0xb2000000000000000000002D0BA3164cc74f58B7" },
  { symbol: "AMZNc", company: "Amazon", address: "0xb200000000000000000000d9192b6B456483C2E8" },
  { symbol: "MSFTc", company: "Microsoft", address: "0xB200000000000000000000Ab99cFa739E253872B" },
  { symbol: "MSTRc", company: "Strategy", address: "0xb2000000000000000000004884b426556b92883d" },
  { symbol: "SNDKc", company: "Sandisk", address: "0xb200000000000000000000397293Cb8cda9a10c5" },
  { symbol: "SPCXc", company: "SpaceX", address: "0xb2000000000000000000007b9fcbd005511aCBd5" },
  { symbol: "TSLAc", company: "Tesla", address: "0xb2000000000000000000001e800a7f5189430cD0" },
] as const;

/** B20's PausableFeature enum, in its ordinal order. */
export const PAUSABLE = ["Transfer", "Mint", "Burn", "Seize"] as const;

/**
 * B20 policy scopes. Each id is keccak256 of the scope's name as the
 * specification's constants page gives it, computed once and checked against
 * that page rather than hashed at runtime, which would need a hashing
 * library for six fixed words. Policy 0 is ALWAYS_ALLOW.
 */
export const POLICY_SCOPES = [
  { key: "TRANSFER_SENDER_POLICY", id: "b81736c875ab819dd97f59f2a6542cfb731ad52b4ae15a6f24df2fb02b0327f5", label: "Who may send" },
  { key: "TRANSFER_RECEIVER_POLICY", id: "8a4b3fa2d8b921852bc0089c6ef0958aa6961897be36fd731330fe2cd23f8363", label: "Who may receive" },
  { key: "TRANSFER_EXECUTOR_POLICY", id: "10be5173aff2a44e748bd9acd8b19fe34689581398a9db7ba2fb671e786ff7d8", label: "Who may move tokens for another" },
  { key: "MINT_RECEIVER_POLICY", id: "a0d5ae037e66a09119acf080a1d807abb9b6d03b6b9130eb19f7c1e6bdb8ffc8", label: "Who may receive new tokens" },
  { key: "SEIZE_EXEMPT_POLICY", id: "edb5da348cfb67af08746d3afd1be81034b50d5c8576f31aff688f39dfd540ed", label: "Who is exempt from seizure" },
  { key: "SEIZE_RECEIVER_POLICY", id: "bf15b19caf5c77422c038bc25f26b8b815c3a14f6d04c6616076b81bcfe07b3d", label: "Who may receive seized tokens" },
] as const;

/** Function selectors: the first four bytes of keccak256 of each signature, as the IB20 reference lists them. */
const SELECTOR = {
  name: "0x06fdde03",
  decimals: "0x313ce567",
  totalSupply: "0x18160ddd",
  supplyCap: "0x8f770ad0",
  uiMultiplier: "0xa60bf13d",
  newUIMultiplier: "0xdc767007",
  effectiveAt: "0x97a4064f",
  isPaused: "0xbc61e733",
  policyId: "0xdb3de624",
} as const;

/** type(uint128).max: B20's "no supply cap". */
const NO_CAP = (1n << 128n) - 1n;
const READ_TIMEOUT_MS = 8_000;

export type StockReading = {
  symbol: string;
  company: string;
  address: string;
  name: string;
  decimals: number;
  totalSupply: bigint;
  /** undefined when the cap is type(uint128).max, which B20 defines as none. */
  supplyCap: bigint | undefined;
  /** 18-decimal fixed point, 1e18 = 1. */
  uiMultiplier: bigint;
  /** A multiplier the operator scheduled, while its time is still ahead of the block. */
  pending: { multiplier: bigint; effectiveAt: number } | undefined;
  paused: (typeof PAUSABLE)[number][];
  policies: { key: string; label: string; id: bigint }[];
};

export type BaseStocksReading =
  | { state: "read"; source: string; block: number; observedAt: string; stocks: (StockReading | { symbol: string; company: string; address: string; unavailable: string })[] }
  | { state: "unavailable"; source: string; reason: string };

const word = (value: bigint | string) => (typeof value === "string" ? value : value.toString(16)).padStart(64, "0");

function decodeString(result: string): string {
  const body = result.replace(/^0x/, "");
  const length = Number(BigInt("0x" + body.slice(64, 128)));
  const bytes = body.slice(128, 128 + length * 2).match(/../g) ?? [];
  return new TextDecoder().decode(new Uint8Array(bytes.map((pair) => parseInt(pair, 16))));
}

/**
 * The endpoint Base mainnet is read through; BASE_RPC_URL points tests at a
 * fixture. Not mainnet.base.org: it allows 25 calls a second, and this page
 * makes 170, which it answered with HTTP 429 for eight of the ten stocks
 * (12 December 2026). publicnode answered all 170 in one batch.
 */
function endpoint(): string {
  return process.env.BASE_RPC_URL?.trim() || "https://base-rpc.publicnode.com";
}

type RpcAnswer = { id: number; result?: string; error?: { message?: string } };

async function rpc(body: unknown): Promise<unknown> {
  const response = await fetch(endpoint(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`answered HTTP ${response.status}`);
  return response.json();
}

const CALLS = [
  ["name", SELECTOR.name],
  ["decimals", SELECTOR.decimals],
  ["totalSupply", SELECTOR.totalSupply],
  ["supplyCap", SELECTOR.supplyCap],
  ["uiMultiplier", SELECTOR.uiMultiplier],
  ["newUIMultiplier", SELECTOR.newUIMultiplier],
  ["effectiveAt", SELECTOR.effectiveAt],
  ...PAUSABLE.map((_, ordinal) => [`paused:${ordinal}`, SELECTOR.isPaused + word(BigInt(ordinal))] as const),
  ...POLICY_SCOPES.map(({ key, id }) => [`policy:${key}`, SELECTOR.policyId + word(id)] as const),
] as const;

async function readStock(stock: (typeof BASE_STOCKS)[number], block: string, blockTime: number): Promise<StockReading> {
  const answers = (await rpc(CALLS.map(([, data], id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: stock.address, data }, block] })))) as RpcAnswer[];
  if (!Array.isArray(answers)) throw new Error("did not answer the batch as a list");
  const read = (name: string): string => {
    const id = CALLS.findIndex(([key]) => key === name);
    const answer = answers.find((entry) => entry.id === id);
    if (typeof answer?.result !== "string") throw new Error(`${name}: ${answer?.error?.message ?? "no answer"}`);
    return answer.result;
  };
  const uint = (name: string) => BigInt(read(name) === "0x" ? "0x0" : read(name));
  const cap = uint("supplyCap");
  const effectiveAt = Number(uint("effectiveAt"));
  return {
    symbol: stock.symbol,
    company: stock.company,
    address: stock.address,
    name: decodeString(read("name")),
    decimals: Number(uint("decimals")),
    totalSupply: uint("totalSupply"),
    supplyCap: cap === NO_CAP ? undefined : cap,
    uiMultiplier: uint("uiMultiplier"),
    pending: effectiveAt > blockTime ? { multiplier: uint("newUIMultiplier"), effectiveAt } : undefined,
    paused: PAUSABLE.filter((_, ordinal) => uint(`paused:${ordinal}`) !== 0n),
    policies: POLICY_SCOPES.map(({ key, label }) => ({ key, label, id: uint(`policy:${key}`) })),
  };
}

let last: { at: number; reading: BaseStocksReading } | undefined;
// A public endpoint limits how often one deployment may ask, and a block
// is a couple of seconds long, so one reading serves every visitor for a minute.
const KEEP_MS = 60_000;

/** Every listed stock at one block; a stock whose calls fail is listed with the reason, never left out. */
export async function readBaseStocks(): Promise<BaseStocksReading> {
  if (last && Date.now() - last.at < KEEP_MS) return last.reading;
  const source = new URL(endpoint()).host;
  let reading: BaseStocksReading;
  try {
    const head = (await rpc({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", false] })) as { result?: { number: string; timestamp: string }; error?: { message?: string } };
    if (!head.result) throw new Error(head.error?.message ?? "no latest block");
    const block = head.result.number;
    const blockTime = Number(BigInt(head.result.timestamp));
    const stocks = await Promise.all(BASE_STOCKS.map((stock) => readStock(stock, block, blockTime).catch((error: unknown) => ({ symbol: stock.symbol, company: stock.company, address: stock.address, unavailable: error instanceof Error ? error.message : String(error) }))));
    reading = { state: "read", source, block: Number(BigInt(block)), observedAt: new Date(blockTime * 1000).toISOString(), stocks };
  } catch (error) {
    reading = { state: "unavailable", source, reason: `${source} could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (reading.state === "read") last = { at: Date.now(), reading };
  return reading;
}
