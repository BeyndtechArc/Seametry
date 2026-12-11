import { USDC_MINT } from "@/lib/allocation/rules";

// The chains the Fund step knows, as configuration rather than code
// (docs/decisions/2026-12-10-fund-step-and-delora.md). Every address here
// was read from Delora's GET /v1/chains and /v1/tokens on 10 December 2026
// (shared/fixtures/delora/chains.json); pinProblems compares the Diamond
// pins against a fresh copy before any quote is made, and refuses a chain
// whose pin no longer matches rather than following Delora to a new
// contract.

export type FundToken = { symbol: string; address: string; decimals: number };

export type ChainEntry = {
  key: string;
  name: string;
  family: "evm" | "svm";
  deloraChainId: number;
  /** The holder may fund from this chain. Turning it off is the kill switch. */
  fundFrom: boolean;
  /** Seametry buys on this chain, so funding may arrive here. */
  fundInto: boolean;
};

export type FundSource = ChainEntry & {
  family: "evm";
  evmChainId: number;
  /** The Delora Diamond every quote's call and approval must name. */
  diamond: string;
  explorerTx: string;
  /** The chain's own coin, which pays its network fee. */
  native: { symbol: string; decimals: number };
  /**
   * A public JSON-RPC endpoint the server reads the holder's source
   * balances through, so the panel can show them on every chain without
   * asking the wallet to switch. The wallet's own reading, on the chain it
   * signs on, still decides before anything is sent.
   */
  rpc: string;
  tokens: FundToken[];
};

const USDC = "USDC";

const base: FundSource = {
  key: "base", name: "Base", family: "evm", deloraChainId: 8453, evmChainId: 8453, fundFrom: true, fundInto: false,
  diamond: "0x12B797D9d7947c4cb97e87178182835e31530597", explorerTx: "https://basescan.org/tx/",
  native: { symbol: "ETH", decimals: 18 }, rpc: "https://mainnet.base.org",
  tokens: [
    { symbol: USDC, address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
    { symbol: "USDT", address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", decimals: 6 },
  ],
};
const ethereum: FundSource = {
  key: "ethereum", name: "Ethereum", family: "evm", deloraChainId: 1, evmChainId: 1, fundFrom: true, fundInto: false,
  diamond: "0x8FE04AcCD609b7Aa08a03Ef7cfa2B04E2A1A5d3d", explorerTx: "https://etherscan.io/tx/",
  native: { symbol: "ETH", decimals: 18 }, rpc: "https://ethereum-rpc.publicnode.com",
  tokens: [{ symbol: USDC, address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 }],
};
const arbitrum: FundSource = {
  key: "arbitrum", name: "Arbitrum", family: "evm", deloraChainId: 42161, evmChainId: 42161, fundFrom: true, fundInto: false,
  diamond: "0x12B797D9d7947c4cb97e87178182835e31530597", explorerTx: "https://arbiscan.io/tx/",
  native: { symbol: "ETH", decimals: 18 }, rpc: "https://arb1.arbitrum.io/rpc",
  tokens: [{ symbol: USDC, address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 }],
};
const optimism: FundSource = {
  key: "optimism", name: "Optimism", family: "evm", deloraChainId: 10, evmChainId: 10, fundFrom: true, fundInto: false,
  diamond: "0x12B797D9d7947c4cb97e87178182835e31530597", explorerTx: "https://optimistic.etherscan.io/tx/",
  native: { symbol: "ETH", decimals: 18 }, rpc: "https://mainnet.optimism.io",
  tokens: [{ symbol: USDC, address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", decimals: 6 }],
};
const polygon: FundSource = {
  key: "polygon", name: "Polygon", family: "evm", deloraChainId: 137, evmChainId: 137, fundFrom: true, fundInto: false,
  diamond: "0x12B797D9d7947c4cb97e87178182835e31530597", explorerTx: "https://polygonscan.com/tx/",
  // polygon-rpc.com answered "API key disabled" on 11 December 2026.
  native: { symbol: "POL", decimals: 18 }, rpc: "https://polygon-bor-rpc.publicnode.com",
  tokens: [{ symbol: USDC, address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 }],
};
// Listed and off: no Seametry buy venue is on Robinhood Chain, and its only
// listed stablecoins are USDG and USDe, which the Fund step has not been
// tested with. Turning it on is a reviewed change, not a flag flip.
const robinhood: FundSource = {
  key: "robinhood", name: "Robinhood Chain", family: "evm", deloraChainId: 4663, evmChainId: 4663, fundFrom: false, fundInto: false,
  diamond: "0x099Cf17C8fA5C1c0E3B8cd2367819240E7680413", explorerTx: "https://robinhoodchain.blockscout.com/tx/",
  // Off, so never read. ETH as its fee coin is assumed, not checked; check
  // it before turning the chain on.
  native: { symbol: "ETH", decimals: 18 }, rpc: "",
  tokens: [{ symbol: "USDG", address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", decimals: 6 }],
};
// Solana is where Seametry buys. Funding from Solana is not in this phase:
// a Solana-origin quote is a transaction to deserialize and allowlist, and
// Delora has not listed the programs it calls.
const solana: ChainEntry = { key: "solana", name: "Solana", family: "svm", deloraChainId: 1000000001, fundFrom: false, fundInto: true };

// The marks are files under public/fund, named by symbol and chain key, so a
// token or chain added to the registry without its file shows its lettered
// tile rather than a broken image.
export const tokenLogo = (symbol: string) => `/fund/tokens/${symbol.toLowerCase()}.png`;
export const chainLogo = (key: string) => `/fund/chains/${key}.svg`;

export const CHAINS = { solana, base, ethereum, arbitrum, optimism, polygon, robinhood };

const evmChains: FundSource[] = [base, ethereum, arbitrum, optimism, polygon, robinhood];

/** The chains a holder may fund from now, in the order the Fund step lists them. */
export const FUND_SOURCES: FundSource[] = evmChains.filter((chain) => chain.fundFrom);

export const SOLANA_DEST = {
  chain: solana,
  deloraChainId: solana.deloraChainId,
  usdc: { symbol: USDC, address: USDC_MINT, decimals: 6 },
  /** Delora's marker for native SOL, as /v1/chains names Solana's native token. */
  sol: { symbol: "SOL", address: "11111111111111111111111111111111", decimals: 9 },
} as const;

/** A source chain and token the Fund step accepts, or undefined. EVM addresses compare without case. */
export function fundSource(chainKey: string, tokenAddress: string): { chain: FundSource; token: FundToken } | undefined {
  const chain = FUND_SOURCES.find((entry) => entry.key === chainKey);
  const token = chain?.tokens.find((entry) => entry.address.toLowerCase() === tokenAddress.toLowerCase());
  return chain && token ? { chain, token } : undefined;
}

/**
 * Each enabled source whose pinned Diamond differs from, or is absent in,
 * Delora's chain list, in words. An empty list means every pin matched.
 */
export function pinProblems(chainsBody: unknown): string[] {
  const listed = (chainsBody as { chains?: unknown })?.chains;
  const chains = Array.isArray(listed) ? (listed as { id?: unknown; DeloraDiamond?: unknown }[]) : [];
  return FUND_SOURCES.flatMap((source) => {
    const entry = chains.find((chain) => chain.id === source.deloraChainId);
    if (!entry) return [`${source.name} is not in Delora's chain list.`];
    if (typeof entry.DeloraDiamond !== "string" || entry.DeloraDiamond.toLowerCase() !== source.diamond.toLowerCase()) {
      return [`${source.name}'s Delora Diamond is listed as ${String(entry.DeloraDiamond)}, not the pinned ${source.diamond}.`];
    }
    return [];
  });
}
