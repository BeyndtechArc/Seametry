"use client";

import { useSyncExternalStore } from "react";
import { relativeEvidenceAge } from "@/lib/storm-fixture";

const unchanging = () => () => {};

/**
 * How long ago a record was made, counted in the reader's browser. The page
 * around it is built once, so an age written at build time would stand still;
 * until the browser counts it, the page states the date.
 */
export function RecordAge({ observedAt, date }: { observedAt: string; date: string }) {
  const age = useSyncExternalStore(unchanging, () => relativeEvidenceAge(observedAt), () => date);
  return <time dateTime={observedAt}>{age}</time>;
}
