// Delora quotes an exact input; the purchase needs an exact amount to
// arrive. The amount is grossed up from what the last quote's minimum says
// the route keeps, until that minimum covers the target. No buffer is added
// on top: the minimum is the on-chain floor of the route, so covering it is
// covering the target.

const ATTEMPTS = 3;

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}

export function grossUp(target: bigint, amount: bigint, minOut: bigint): bigint {
  if (minOut <= 0n) throw new Error("A quote with no minimum output cannot be scaled.");
  return ceilDiv(target * amount, minOut);
}

/**
 * The first amount to quote. A stablecoin into a stablecoin starts at the
 * target in the source's decimals; anything else (USDC into SOL) has no
 * price to start from, so it probes with one whole source token and lets
 * grossUp scale from the answer.
 */
export function firstAmount({ target, destDecimals, sourceDecimals, stable }: { target: bigint; destDecimals: number; sourceDecimals: number; stable: boolean }): bigint {
  if (!stable) return 10n ** BigInt(sourceDecimals);
  return sourceDecimals >= destDecimals
    ? target * 10n ** BigInt(sourceDecimals - destDecimals)
    : ceilDiv(target, 10n ** BigInt(destDecimals - sourceDecimals));
}

export async function sizeFunding<Q extends { minOut: bigint }>({ target, first, cap, quote, describe = (atoms) => `${atoms.toString()} atoms` }: {
  target: bigint;
  first: bigint;
  /** The largest input the deployment allows for one funding, in source atoms. */
  cap: bigint;
  quote: (amount: bigint) => Promise<Q | { refused: string }>;
  /** Writes source atoms in the holder's units for a refusal. */
  describe?: (atoms: bigint) => string;
}): Promise<{ amount: bigint; quote: Q } | { refused: string }> {
  let amount = first;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (amount > cap) return { refused: `Covering this needs more than ${describe(cap)}, the cap one funding may send. Lower the amount, or fund in parts.` };
    const answer = await quote(amount);
    if ("refused" in answer) return answer;
    if (answer.minOut >= target) return { amount, quote: answer };
    if (answer.minOut <= 0n) return { refused: "The route's minimum output is zero, so it cannot be sized." };
    amount = grossUp(target, amount, answer.minOut);
  }
  return { refused: `After ${ATTEMPTS} quotes the route's minimum still fell short of what the purchase needs. Try again, or choose another source.` };
}
