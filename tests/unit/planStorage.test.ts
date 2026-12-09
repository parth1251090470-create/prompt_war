import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  carryOverChecklistProgress,
  clearLastPlan,
  getPlanId,
  parseChecklistProgress,
  parseSavedPlan,
  readChecklistProgressRaw,
  readLastPlanRaw,
  saveChecklistProgress,
  saveLastPlan,
  subscribeToPlanStorage,
} from "@/lib/planStorage";
import { buildDemoBudget, buildDemoChecklist, buildDemoSchedule } from "@/lib/agents/demo";
import { EventInputSchema, type FinalPlan } from "@/lib/schemas/event";
import { itemAt } from "@/tests/fixtures/itemAt";

/** A minimal browser window: events plus a Map-backed localStorage. */
function stubWindow(storage: Partial<Storage> | "blocked") {
  const target = new EventTarget();
  const win = {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    get localStorage(): Storage {
      if (storage === "blocked") throw new Error("SecurityError");
      return storage as Storage;
    },
  };
  vi.stubGlobal("window", win);
  return win;
}

function mapStorage(): Partial<Storage> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const input = EventInputSchema.parse({
  eventType: "Product Launch",
  date: "2099-06-01",
  budget: 100000,
  guests: 80,
});

const plan: FinalPlan = {
  input,
  mastermindSummary: "Split into workstreams.",
  tasks: [],
  schedule: buildDemoSchedule(input, true).slots,
  budget: buildDemoBudget(input, true),
  checklist: buildDemoChecklist(input).items,
  revisions: [],
  devilAdvocateSummary: "Approved.",
  approved: true,
  unresolvedIssues: [],
  isDemoMode: true,
  refinements: [],
};

describe("planStorage", () => {
  let storage: ReturnType<typeof mapStorage>;

  beforeEach(() => {
    storage = mapStorage();
    stubWindow(storage);
  });

  afterEach(() => {
    clearLastPlan();
    vi.unstubAllGlobals();
  });

  it("saves and restores the last plan, and notifies subscribers", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeToPlanStorage(onChange);
    saveLastPlan(plan);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(parseSavedPlan(readLastPlanRaw())).toEqual(plan);
    unsubscribe();
    saveLastPlan(plan);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("ignores saved plans that are missing, unreadable or invalid", () => {
    expect(parseSavedPlan(null)).toBeNull();
    expect(parseSavedPlan("{not json")).toBeNull();
    expect(parseSavedPlan(JSON.stringify({ input: {} }))).toBeNull();
  });

  it("keeps only ticked items from saved checklist progress", () => {
    expect(parseChecklistProgress(null)).toEqual({});
    expect(parseChecklistProgress("oops")).toEqual({});
    expect(parseChecklistProgress("42")).toEqual({});
    expect(parseChecklistProgress('{"a":true,"b":false,"c":"yes"}')).toEqual({ a: true });
  });

  it("clears the plan together with its checklist progress", () => {
    const id = getPlanId(plan);
    saveLastPlan(plan);
    saveChecklistProgress(id, { [itemAt(plan.checklist, 0).id]: true });
    clearLastPlan();
    expect(readLastPlanRaw()).toBeNull();
    expect(readChecklistProgressRaw(id)).toBeNull();
  });

  it("gives the same plan the same id and a different brief a different one", () => {
    expect(getPlanId(plan)).toBe(getPlanId(structuredClone(plan)));
    expect(getPlanId({ ...plan, input: { ...input, guests: 81 } })).not.toBe(getPlanId(plan));
  });

  it("carries ticks over to a refined plan only for unchanged tasks", () => {
    const kept = itemAt(plan.checklist, 0);
    const rewritten = itemAt(plan.checklist, 1);
    saveChecklistProgress(getPlanId(plan), { [kept.id]: true, [rewritten.id]: true });
    const refined: FinalPlan = {
      ...plan,
      input: { ...input, guests: 120 },
      checklist: plan.checklist.map((item) =>
        item.id === rewritten.id ? { ...item, task: `${item.task} (updated)` } : item
      ),
    };
    carryOverChecklistProgress(plan, refined);
    expect(parseChecklistProgress(readChecklistProgressRaw(getPlanId(refined)))).toEqual({
      [kept.id]: true,
    });
  });

  it("keeps working in memory when localStorage is blocked", () => {
    stubWindow("blocked");
    saveLastPlan(plan);
    expect(parseSavedPlan(readLastPlanRaw())).toEqual(plan);
  });

  it("keeps working in memory when localStorage is full", () => {
    stubWindow({
      ...storage,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      getItem: () => null,
    });
    saveChecklistProgress("p1", { a: true });
    expect(parseChecklistProgress(readChecklistProgressRaw("p1"))).toEqual({ a: true });
  });
});
