import { afterEach, describe, expect, it } from "vitest";
import {
  clearPlanCache,
  computePlanCacheKey,
  getCachedPlan,
  setCachedPlan,
} from "@/lib/cache/planCache";
import type { EventInput, FinalPlan, StreamEvent } from "@/lib/schemas/event";

describe("planCache", () => {
  afterEach(() => {
    clearPlanCache();
  });

  const baseInput: EventInput = {
    eventType: "Art Exhibition",
    date: "2099-05-15",
    budget: 150000,
    currency: "INR",
    guests: 80,
    startTime: "18:00",
    location: "",
    requirements: "",
  };

  it("produces distinct keys when any input field changes", () => {
    const k1 = computePlanCacheKey(baseInput);
    const k2 = computePlanCacheKey({ ...baseInput, currency: "USD" });
    const k3 = computePlanCacheKey({ ...baseInput, guests: 81 });
    expect(k1).not.toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it("keeps event-type casing in the key but ignores surrounding whitespace", () => {
    const k1 = computePlanCacheKey(baseInput);
    expect(computePlanCacheKey({ ...baseInput, eventType: "  Art Exhibition " })).toBe(k1);
    expect(computePlanCacheKey({ ...baseInput, eventType: "art exhibition" })).not.toBe(k1);
  });

  it("separates plans by arrival time, location and requirements", () => {
    const k1 = computePlanCacheKey(baseInput);
    expect(computePlanCacheKey({ ...baseInput, startTime: "10:00" })).not.toBe(k1);
    expect(computePlanCacheKey({ ...baseInput, location: "Pune" })).not.toBe(k1);
    expect(computePlanCacheKey({ ...baseInput, requirements: "Vegan menu" })).not.toBe(k1);
  });

  it("stores and replays plan + event trail within TTL and expires after", () => {
    const key = computePlanCacheKey(baseInput);
    const dummyPlan: FinalPlan = {
      input: baseInput,
      mastermindSummary: "Plan",
      tasks: [],
      schedule: [],
      budget: { items: [], contingencyNote: "10%" },
      checklist: [],
      revisions: [],
      devilAdvocateSummary: "Approved",
      approved: true,
      unresolvedIssues: [],
      isDemoMode: true,
      refinements: [],
    };
    const events: StreamEvent[] = [{ type: "complete", plan: dummyPlan, cached: false }];

    setCachedPlan(key, dummyPlan, events, 10_000);
    const hit = getCachedPlan(key, 60_000, 20_000);
    expect(hit).not.toBeNull();
    expect(hit?.events).toHaveLength(1);

    const expired = getCachedPlan(key, 60_000, 80_000);
    expect(expired).toBeNull();
  });
});
