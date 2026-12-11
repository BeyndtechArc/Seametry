import { encodeAllowance, encodeApprove, encodeBalanceOf, hexQuantity, uintFrom } from "@/lib/fund/evm";

// The EVM side of the Fund step, over the wallet's own EIP-1193 provider
// and nothing else: no RPC of Seametry's, so the content-security policy
// names no new origin, and no wallet library, so the page ships no new
// dependency. Wallets are found by EIP-6963 announcement, with the legacy
// window.ethereum as the one fallback.

export type Eip1193 = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };
export type EvmWallet = { name: string; provider: Eip1193 };

type Announcement = CustomEvent<{ info: { name: string; uuid: string }; provider: Eip1193 }>;

export function discoverEvmWallets(waitMs = 250): Promise<EvmWallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, EvmWallet>();
    const listen = (event: Event) => {
      const { info, provider } = (event as Announcement).detail ?? {};
      if (info?.uuid && provider) found.set(info.uuid, { name: info.name, provider });
    };
    window.addEventListener("eip6963:announceProvider", listen);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", listen);
      const legacy = (window as unknown as { ethereum?: Eip1193 }).ethereum;
      if (found.size === 0 && legacy) found.set("legacy", { name: "Browser wallet", provider: legacy });
      resolve([...found.values()]);
    }, waitMs);
  });
}

/** EIP-1193's code for a request the holder rejected in the wallet. */
export function declined(error: unknown): boolean {
  return (error as { code?: unknown })?.code === 4001;
}

type WalletError = { code?: unknown; message?: unknown; data?: { message?: unknown } | unknown; cause?: unknown };

/**
 * A wallet's error in words a holder can act on. Wallets often put the
 * node's reason under data or cause and a bare "Unexpected error" on top,
 * so the deepest message is read first; the numeric code is kept beside
 * it, since it is what a wallet's support asks for.
 */
export function walletProblem(error: unknown): string {
  const seen = error as WalletError;
  const nested = [(seen?.data as { message?: unknown })?.message, (seen?.cause as WalletError)?.message, seen?.message];
  const message = nested.find((entry): entry is string => typeof entry === "string" && entry.trim() !== "") ?? String(error);
  const code = typeof seen?.code === "number" || typeof seen?.code === "string" ? ` (wallet error ${seen.code})` : "";
  if (/insufficient funds/i.test(message)) return `The wallet reports too little to cover the amount and the network fee: ${message}${code}`;
  return `${message}${code}`;
}

export async function requestAccount(provider: Eip1193): Promise<string> {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  if (!accounts?.[0]) throw new Error("The wallet shared no account.");
  return accounts[0];
}

/** Asks the wallet to switch to chainId, and confirms it did; refuses to continue on any other chain. */
export async function switchToChain(provider: Eip1193, chainId: number, name: string): Promise<void> {
  const current = Number(uintFrom((await provider.request({ method: "eth_chainId" })) as string));
  if (current === chainId) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexQuantity(chainId) }] });
  } catch (error) {
    if ((error as { code?: unknown })?.code === 4902) throw new Error(`Your wallet does not have ${name} added. Add ${name} in the wallet, then try again.`);
    throw error;
  }
  const after = Number(uintFrom((await provider.request({ method: "eth_chainId" })) as string));
  if (after !== chainId) throw new Error(`Your wallet is still on another chain. Switch it to ${name} and try again.`);
}

export async function tokenBalance(provider: Eip1193, token: string, owner: string): Promise<bigint> {
  return uintFrom((await provider.request({ method: "eth_call", params: [{ to: token, data: encodeBalanceOf(owner) }, "latest"] })) as string);
}

export async function nativeBalance(provider: Eip1193, owner: string): Promise<bigint> {
  return uintFrom((await provider.request({ method: "eth_getBalance", params: [owner, "latest"] })) as string);
}

/**
 * Asks the wallet's node whether the call would run, before the wallet is
 * asked to sign it. A node that refuses names its reason here, where a
 * wallet's own prompt often says only that something went wrong. A wallet
 * that does not offer the method (4200, -32601) is not a refusal.
 */
export async function wouldRun(provider: Eip1193, from: string, call: { to: string; value: string; data: string }): Promise<{ ok: true } | { refused: string }> {
  try {
    await provider.request({ method: "eth_estimateGas", params: [{ from, to: call.to, data: call.data, value: call.value }] });
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    if (code === 4200 || code === -32601) return { ok: true };
    return { refused: walletProblem(error) };
  }
}

export async function allowance(provider: Eip1193, token: string, owner: string, spender: string): Promise<bigint> {
  return uintFrom((await provider.request({ method: "eth_call", params: [{ to: token, data: encodeAllowance(owner, spender) }, "latest"] })) as string);
}

export async function approve(provider: Eip1193, from: string, token: string, spender: string, amount: bigint): Promise<string> {
  return (await provider.request({ method: "eth_sendTransaction", params: [{ from, to: token, data: encodeApprove(spender, amount), value: "0x0" }] })) as string;
}

export async function send(provider: Eip1193, from: string, call: { to: string; value: string; data: string }): Promise<string> {
  return (await provider.request({ method: "eth_sendTransaction", params: [{ from, to: call.to, data: call.data, value: call.value }] })) as string;
}

/** Waits for a transaction's receipt through the wallet; true when it succeeded, false when it reverted. */
export async function confirmed(provider: Eip1193, hash: string, timeoutMs = 180_000, everyMs = 2_000): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const receipt = (await provider.request({ method: "eth_getTransactionReceipt", params: [hash] })) as { status?: string } | null;
    if (receipt?.status) return uintFrom(receipt.status) === 1n;
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
  throw new Error("The transaction was not confirmed within three minutes. Check it in your wallet before trying again.");
}
