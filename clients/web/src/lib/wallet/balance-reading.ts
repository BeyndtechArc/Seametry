import { useEffect, useState } from "react";
import type { BalanceShown } from "@seametry/ui/asset-select";
import { formatBalance } from "@/lib/amount";
import type { Balances } from "@/lib/wallet/balances";

/** Sent on window when a funding arrived and every wallet balance on the page should be read again. */
export const BALANCES_CHANGED = "seametry:balances-changed";

export type BalanceReading = { state: "reading" } | { state: "read"; balances: Balances } | { state: "unavailable"; reason: string };

/**
 * The wallet's Solana balances, read on connection, whenever `refresh`
 * changes, and whenever BALANCES_CHANGED is sent. Every refresh has its own
 * request key; until that key has an answer the reading is "reading", so no
 * state is set before the fetch returns.
 */
export function useBalances(owner: string | undefined, network: "devnet" | "mainnet", refresh = 0): BalanceReading | undefined {
  const [changed, setChanged] = useState(0);
  useEffect(() => {
    const reread = () => setChanged((value) => value + 1);
    window.addEventListener(BALANCES_CHANGED, reread);
    return () => window.removeEventListener(BALANCES_CHANGED, reread);
  }, []);
  const request = owner ? `${owner}|${network}|${refresh}|${changed}` : undefined;
  const [answer, setAnswer] = useState<{ request: string; reading: BalanceReading }>();
  useEffect(() => {
    if (!request || !owner) return;
    let current = true;
    const settle = (reading: BalanceReading) => {
      if (current) setAnswer({ request, reading });
    };
    fetch(`/api/wallet/balances?owner=${owner}&network=${network}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        settle(response.ok ? { state: "read", balances: body as Balances } : { state: "unavailable", reason: body.error ?? `The balance request answered ${response.status}.` });
      })
      .catch((error: unknown) => settle({ state: "unavailable", reason: error instanceof Error ? error.message : "The balance request did not complete." }));
    return () => {
      current = false;
    };
  }, [request, owner, network]);
  if (!request) return undefined;
  return answer?.request === request ? answer.reading : { state: "reading" };
}

/** One asset of a reading, as a Transfer card's balance line shows it. */
export function shownHolding(reading: BalanceReading | undefined, asset: string): BalanceShown {
  if (!reading || reading.state === "reading") return { state: "reading" };
  if (reading.state === "unavailable") return reading;
  const holding = reading.balances.holdings.find((entry) => entry.asset === asset);
  return { state: "read", figure: holding ? `${formatBalance(holding.atoms, holding.scale)} ${asset}` : undefined, source: reading.balances.source, observedAt: reading.balances.observedAt };
}

/** The atoms of one asset in a reading, for quick amounts; undefined until read. */
export function heldAtoms(reading: BalanceReading | undefined, asset: string): bigint | undefined {
  if (reading?.state !== "read") return undefined;
  const holding = reading.balances.holdings.find((entry) => entry.asset === asset);
  return holding ? BigInt(holding.atoms) : undefined;
}
