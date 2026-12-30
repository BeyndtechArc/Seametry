"use client";

import { useSyncExternalStore } from "react";
import { relativeEvidenceAge } from "@/lib/storm-fixture";

const unchanging = () => () => {};

/**
 * How long ago a record was made, counted in the reader's browser. The pages
 * that show one are built once, so an age written at build time would stand
 * still. Undefined until the browser counts it, when only the date is stated.
 */
function useRecordAge(observedAt: string) {
  return useSyncExternalStore(unchanging, () => relativeEvidenceAge(observedAt), () => undefined);
}

/** The age, in place of the date it is counted from. */
export function RecordAge({ observedAt, date }: { observedAt: string; date: string }) {
  return <time dateTime={observedAt}>{useRecordAge(observedAt) ?? date}</time>;
}

/** The date, followed by the age. */
export function DatedRecordAge({ observedAt, date }: { observedAt: string; date: string }) {
  const age = useRecordAge(observedAt);
  return <time dateTime={observedAt}>{age ? `${date} (${age} ago)` : date}</time>;
}
