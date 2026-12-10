import { parseAmount } from "../amount";

// What the holder typed in the standalone Fund wallet dialog: the amount
// they want to arrive, in whole units of the asset, turned into the atoms
// /api/fund/quote takes as targetAtoms. Integer atoms only; parseAmount
// refuses more decimals than the asset carries rather than rounding.

export type ArrivalAsset = "USDC" | "SOL";

export function arrivalTarget(typed: string, asset: ArrivalAsset): { atoms: string } | { refused: string } {
  if (typed.trim() === "") return { refused: `Type how much ${asset} should arrive.` };
  const parsed = parseAmount(typed, asset === "SOL" ? 9 : 6);
  if ("refused" in parsed) return parsed;
  if (parsed.atoms === 0n) return { refused: "The amount to arrive must be more than zero." };
  return { atoms: parsed.atoms.toString() };
}
