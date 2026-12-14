import { FinalPlanSchema, type FinalPlan } from "@/lib/schemas/event";

/**
 * Browser persistence for the last plan and its checklist progress, so a reload or a
 * closed tab does not lose work.
 *
 * Exposed as a small external store (subscribe + raw string snapshots) for React's
 * useSyncExternalStore; see lib/usePlanStorage.ts. When localStorage is unavailable
 * (blocked storage, quota exceeded) values are kept in memory for the session instead.
 */

const LAST_PLAN_KEY = "agent-trio:last-plan";
const CHECKLIST_KEY_PREFIX = "agent-trio:checklist:";
const CHANGE_EVENT = "agent-trio:storage-change";

const memoryFallback = new Map<string, string>();

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  try {
    const value = getStorage()?.getItem(key);
    if (value !== null && value !== undefined) return value;
  } catch {
    // Fall through to the in-memory copy.
  }
  return memoryFallback.get(key) ?? null;
}

function writeRaw(key: string, value: string | null): void {
  if (value === null) memoryFallback.delete(key);
  else memoryFallback.set(key, value);
  try {
    const storage = getStorage();
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    // Storage blocked or full: the in-memory copy keeps this session working.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Subscribes to changes from this tab and from other tabs. */
export function subscribeToPlanStorage(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Stable id for a plan, derived from its brief and checklist ids (FNV-1a hash).
 * Used for checklist progress keys and calendar UIDs.
 */
export function getPlanId(plan: FinalPlan): string {
  const source = JSON.stringify({ input: plan.input, tasks: plan.checklist.map((i) => i.id) });
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** The last plan as saved in this browser, unparsed; null when there is none. */
export function readLastPlanRaw(): string | null {
  return readRaw(LAST_PLAN_KEY);
}

/**
 * Parses a saved plan; null when absent, unreadable, in an older format, or for an
 * event date that has passed.
 */
export function parseSavedPlan(raw: string | null): FinalPlan | null {
  if (!raw) return null;
  try {
    const parsed = FinalPlanSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Saves the plan in this browser so a reload brings it back. */
export function saveLastPlan(plan: FinalPlan): void {
  writeRaw(LAST_PLAN_KEY, JSON.stringify(plan));
}

/** Forgets the saved plan and its checklist progress. */
export function clearLastPlan(): void {
  const plan = parseSavedPlan(readLastPlanRaw());
  if (plan) writeRaw(CHECKLIST_KEY_PREFIX + getPlanId(plan), null);
  writeRaw(LAST_PLAN_KEY, null);
}

/** The saved checklist ticks of a plan, unparsed; null when there are none. */
export function readChecklistProgressRaw(planId: string): string | null {
  return readRaw(CHECKLIST_KEY_PREFIX + planId);
}

/** Parses saved progress into { itemId: true } for ticked items. */
export function parseChecklistProgress(raw: string | null): Record<string, boolean> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, boolean] => entry[1] === true)
    );
  } catch {
    return {};
  }
}

/** Saves which checklist items of a plan are ticked. */
export function saveChecklistProgress(planId: string, checked: Record<string, boolean>): void {
  writeRaw(CHECKLIST_KEY_PREFIX + planId, JSON.stringify(checked));
}

/**
 * Keeps ticks when a plan is refined: a task stays ticked if the refined checklist still
 * has an item with the same id and the same task text.
 */
export function carryOverChecklistProgress(from: FinalPlan, to: FinalPlan): void {
  const ticked = parseChecklistProgress(readChecklistProgressRaw(getPlanId(from)));
  const before = new Map(from.checklist.map((item) => [item.id, item.task]));
  const kept = Object.fromEntries(
    to.checklist
      .filter((item) => ticked[item.id] && before.get(item.id) === item.task)
      .map((item) => [item.id, true] as const)
  );
  // Always written: when the refined plan keeps the same id, ticks on rewritten tasks
  // must be cleared rather than left on items they no longer describe.
  saveChecklistProgress(getPlanId(to), kept);
}
