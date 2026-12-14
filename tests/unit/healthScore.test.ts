import { describe, expect, it } from "vitest";
import { computePlanHealthScore } from "@/lib/client/healthScore";
import { fixtureIssue, makePlan } from "@/tests/fixtures/plan";

describe("computePlanHealthScore", () => {
  it("returns 100 Excellent for a verified plan passing all guardrails", () => {
    const plan = makePlan({ revisions: [], approved: true, unresolvedIssues: [] });
    const result = computePlanHealthScore(plan);
    expect(result.score).toBe(100);
    expect(result.label).toBe("Excellent");
    expect(result.summary).toContain("100/100");
  });

  it("never returns a perfect score when a plan needs review or has unresolved issues", () => {
    const unapproved = makePlan({
      approved: false,
      unresolvedIssues: [{ ...fixtureIssue, source: "devils_advocate" }],
    });
    const result = computePlanHealthScore(unapproved);
    expect(result.score).toBeLessThanOrEqual(79);
    expect(result.label).toBe("Needs attention");
  });

  it("clamps the score at 0 when many severe guardrail failures occur", () => {
    const broken = makePlan({
      approved: false,
      schedule: [{ startTime: "18:00", endTime: "18:00", title: "Bad", owner: "X", notes: "Bad" }],
      budget: {
        items: [
          { category: "Decor", amount: 999999, percentage: 100, rationale: "Overspend" },
          { category: "Lighting", amount: 999999, percentage: 100, rationale: "Overspend" },
        ],
        contingencyNote: "None",
      },
      checklist: [],
      unresolvedIssues: [
        fixtureIssue,
        { ...fixtureIssue, area: "schedule", problem: "Overlap" },
        { ...fixtureIssue, area: "checklist", problem: "Missing safety" },
      ],
    });
    const result = computePlanHealthScore(broken);
    expect(result.score).toBe(0);
    expect(result.label).toBe("Needs attention");
  });
});
