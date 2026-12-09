"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { FinalPlan } from "@/lib/schemas/event";
import { getTodayDateString } from "@/lib/schemas/event";
import {
  parseChecklistProgress,
  parseSavedPlan,
  readChecklistProgressRaw,
  readLastPlanRaw,
  subscribeToPlanStorage,
} from "@/lib/planStorage";

// The server has no browser storage or visitor time zone: it renders "nothing saved".
const serverSnapshot = () => null;
const neverChanges = () => () => {};

/** The plan saved in this browser, or null. */
export function useSavedPlan(): FinalPlan | null {
  const raw = useSyncExternalStore(subscribeToPlanStorage, readLastPlanRaw, serverSnapshot);
  return useMemo(() => parseSavedPlan(raw), [raw]);
}

/** Ticked checklist items for a plan, as { itemId: true }. */
export function useChecklistProgress(planId: string): Record<string, boolean> {
  const raw = useSyncExternalStore(
    subscribeToPlanStorage,
    () => readChecklistProgressRaw(planId),
    serverSnapshot
  );
  return useMemo(() => parseChecklistProgress(raw), [raw]);
}

/** Today's date on the visitor's calendar; null during server rendering. */
export function useLocalToday(): string | null {
  return useSyncExternalStore(neverChanges, getTodayDateString, serverSnapshot);
}
