// The Seametry funding fee is sent to Delora as a fraction and recorded as
// whole basis points. 0.05% at launch (decision record, 10 December 2026);
// DELORA_FUNDING_FEE changes it without a code change. A fraction that is
// not a whole number of basis points is refused rather than rounded, so the
// recorded bps and the fee Delora charges cannot differ.
export const DEFAULT_FUNDING_FEE = "0.0005";

/** Delora accepts 0 to 0.1; Seametry caps lower, at 1%, until a reviewed change says otherwise. */
const MAX_BPS = 100;

export function feeBpsOf(value: string | undefined): { fee: string; bps: number } | { refused: string } {
  const fee = value === undefined || value.trim() === "" ? DEFAULT_FUNDING_FEE : value.trim();
  const match = /^0(?:\.(\d{1,4}))?$|^0?\.(\d{1,4})$/.exec(fee);
  if (!match) return { refused: `DELORA_FUNDING_FEE "${fee}" is not a fraction with at most four decimal places, such as 0.0005 for 0.05%.` };
  const digits = (match[1] ?? match[2] ?? "").padEnd(4, "0");
  const bps = Number(digits);
  if (bps > MAX_BPS) return { refused: `DELORA_FUNDING_FEE "${fee}" is ${bps} bps; the Fund step allows at most ${MAX_BPS}.` };
  return { fee, bps };
}
