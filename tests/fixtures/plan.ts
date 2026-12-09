import { buildDemoBudget, buildDemoChecklist, buildDemoSchedule } from "@/lib/agents/demo";
import { EventInputSchema, type CritiqueIssue, type FinalPlan } from "@/lib/schemas/event";

/** A valid event brief far enough in the future to never expire. */
export const fixtureInput = EventInputSchema.parse({
  eventType: "Product Launch",
  date: "2099-06-01",
  budget: 100000,
  currency: "INR",
  guests: 80,
  startTime: "18:00",
  location: "Pune",
  requirements: "Wheelchair access",
});

export const fixtureIssue: CritiqueIssue = {
  severity: "high",
  area: "budget",
  problem: "Budget lines exceed the total by INR 5,000.",
  fix_instruction: "Reduce decor by INR 5,000.",
  source: "validator",
};

/** A complete, approved Demo Mode plan built from the fixture brief. */
export function makePlan(overrides: Partial<FinalPlan> = {}): FinalPlan {
  return {
    input: fixtureInput,
    mastermindSummary: "Split into four workstreams.",
    tasks: [],
    schedule: buildDemoSchedule(fixtureInput, true).slots,
    budget: buildDemoBudget(fixtureInput, true),
    checklist: buildDemoChecklist(fixtureInput).items,
    revisions: [],
    devilAdvocateSummary: "All guardrails passed.",
    approved: true,
    unresolvedIssues: [],
    isDemoMode: true,
    refinements: [],
    ...overrides,
  };
}
