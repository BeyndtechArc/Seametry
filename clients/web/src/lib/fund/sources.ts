import "server-only";
import { FUND_SOURCES, type FundSource } from "@/lib/chains/registry";
import { canonicalQuantity, encodeBalanceOf, uintFrom } from "@/lib/fund/evm";

// The Fund step's reads of its source chains, made on the server through each
// chain's public RPC (registry.ts), so the browser's content-security policy
// names no new origin and nothing depends on which RPC methods a wallet
// passes through. What an EVM address holds on every offered chain, shown
// beside every source; and, just before the transfer is signed, whether the
// chain would run it. The balances inform the holder's choice only: before
// anything is signed, the browser reads the balance again through the
// wallet, on the chain it signs.

export type ChainHoldings =
  | { chain: string; source: string; native: string; tokens: Record<string, string> }
  | { chain: string; source: string; unavailable: string };

export type SourceHoldings = { observedAt: string; chains: ChainHoldings[] };

const READ_TIMEOUT_MS = 8_000;

/**
 * The endpoint a chain is read through. FUND_EVM_RPC_OVERRIDE points every
 * chain at one base URL, the chain's key appended, so tests answer from a
 * fixture instead of mainnet.
 */
function endpointFor(chain: FundSource): string {
  const override = process.env.FUND_EVM_RPC_OVERRIDE?.trim();
  return override ? `${override.replace(/\/$/, "")}/${chain.key}` : chain.rpc;
}

type RpcAnswer = { id: number; result?: string; error?: { message?: string } };

async function readChain(chain: FundSource, address: string): Promise<ChainHoldings> {
  const endpoint = endpointFor(chain);
  const source = new URL(endpoint).host;
  const calls = [
    { jsonrpc: "2.0", id: 0, method: "eth_getBalance", params: [address, "latest"] },
    ...chain.tokens.map((token, index) => ({ jsonrpc: "2.0", id: index + 1, method: "eth_call", params: [{ to: token.address, data: encodeBalanceOf(address) }, "latest"] })),
  ];
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(calls),
      cache: "no-store",
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (!response.ok) return { chain: chain.key, source, unavailable: `${source} answered HTTP ${response.status}.` };
    const answers = (await response.json()) as RpcAnswer[];
    if (!Array.isArray(answers)) return { chain: chain.key, source, unavailable: `${source} did not answer the batch as a list.` };
    const read = (id: number): string => {
      const answer = answers.find((entry) => entry.id === id);
      if (typeof answer?.result !== "string") throw new Error(answer?.error?.message ?? `no answer for request ${id}`);
      return uintFrom(answer.result).toString();
    };
    const tokens = Object.fromEntries(chain.tokens.map((token, index) => [token.address, read(index + 1)]));
    return { chain: chain.key, source, native: read(0), tokens };
  } catch (error) {
    return { chain: chain.key, source, unavailable: `${source} could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Every offered chain, in registry order; a chain that could not be read is listed with its reason, never left out. */
export async function readSourceHoldings(address: string): Promise<SourceHoldings> {
  const chains = await Promise.all(FUND_SOURCES.map((chain) => readChain(chain, address)));
  return { observedAt: new Date().toISOString(), chains };
}

export type TransferCheck = { runs: true; source: string } | { refused: string; source: string } | { unchecked: string };

/**
 * Asks the source chain's node whether the transfer would run, with
 * eth_estimateGas from the sending address. Phantom answered this method,
 * asked through the wallet, with "Missing or invalid parameters" (11
 * December 2026), so the node is asked directly. A node that answers with an
 * error is refusing the call and names its reason; a node that cannot be
 * reached leaves the transfer unchecked, for the wallet's own simulation.
 */
export async function checkTransfer(chainKey: string, from: string, call: { to: string; value: string; data: string }): Promise<TransferCheck> {
  const chain = FUND_SOURCES.find((entry) => entry.key === chainKey);
  if (!chain) return { unchecked: `${chainKey} is not a chain the Fund step offers.` };
  if (!chain.rpc && !process.env.FUND_EVM_RPC_OVERRIDE?.trim()) return { unchecked: `${chain.name} has no public RPC in the registry.` };
  const endpoint = endpointFor(chain);
  const source = new URL(endpoint).host;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_estimateGas", params: [{ from, to: call.to, data: call.data, value: canonicalQuantity(call.value) }] }),
      cache: "no-store",
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (!response.ok) return { unchecked: `${source} answered HTTP ${response.status}.` };
    const answer = (await response.json()) as RpcAnswer;
    if (typeof answer.result === "string") return { runs: true, source };
    return { refused: answer.error?.message ?? `${source} answered without a result or a reason.`, source };
  } catch (error) {
    return { unchecked: `${source} could not be asked: ${error instanceof Error ? error.message : String(error)}` };
  }
}
