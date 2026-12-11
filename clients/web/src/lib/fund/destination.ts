import "server-only";

import { SOLANA_DEST, type FundToken } from "@/lib/chains/registry";
import { lamports, tokenAtoms } from "@/lib/wallet/balances";

/** The wallet's balance of a Fund step destination token, read from Solana mainnet. */
export async function destinationAtoms(endpoint: string, wallet: string, token: FundToken): Promise<bigint> {
  return BigInt(token.address === SOLANA_DEST.sol.address ? await lamports(endpoint, wallet) : await tokenAtoms(endpoint, wallet, token.address));
}
