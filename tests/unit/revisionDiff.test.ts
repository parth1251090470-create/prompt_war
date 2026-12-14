import { describe, expect, it } from "vitest";
import { buildRevisionAreaDiffs } from "@/lib/client/revisionDiff";
import type { CritiqueIssue, RevisionRecord } from "@/lib/schemas/event";

const budgetIssue1: CritiqueIssue = {
  severity: "high",
  area: "budget",
  problem: "Overspent by 14,400.",
  fix_instruction: "Trim venue and AV by 14,400.",
  source: "validator",
};

const budgetIssue2: CritiqueIssue = {
  severity: "medium",
  area: "budget",
  problem: "Contingency reserve is 0%.",
  fix_instruction: "Add an 8% contingency reserve.",
  source: "validator",
};

const scheduleIssue: CritiqueIssue = {
  severity: "high",
  area: "schedule",
  problem: "Arrival overlaps Main Program.",
  fix_instruction: "Start Main Program at 18:30.",
  source: "devils_advocate",
};

describe("buildRevisionAreaDiffs", () => {
  it("groups issues by area in Schedule -> Budget -> Checklist order", () => {
    const rev: RevisionRecord = {
      revision: 1,
      issues: [budgetIssue1, scheduleIssue, budgetIssue2],
      fixedAreas: ["budget", "schedule"],
      timestamp: new Date(0).toISOString(),
    };

    const diffs = buildRevisionAreaDiffs(rev, [], true);
    expect(diffs).toHaveLength(2);
    expect(diffs[0]?.area).toBe("schedule");
    expect(diffs[0]?.beforeSummary).toBe(scheduleIssue.problem);
    expect(diffs[0]?.afterSummary).toBe(scheduleIssue.fix_instruction);
    expect(diffs[0]?.resolved).toBe(true);

    expect(diffs[1]?.area).toBe("budget");
    expect(diffs[1]?.beforeSummary).toContain("2 issues:");
    expect(diffs[1]?.afterSummary).toContain("2 fixes applied:");
    expect(diffs[1]?.resolved).toBe(true);
  });

  it("marks an area as unresolved when still present in unresolvedIssues on the final revision", () => {
    const rev: RevisionRecord = {
      revision: 2,
      issues: [budgetIssue1],
      fixedAreas: ["budget"],
      timestamp: new Date(0).toISOString(),
    };

    const diffs = buildRevisionAreaDiffs(rev, [budgetIssue1], true);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]?.resolved).toBe(false);
    expect(diffs[0]?.afterSummary).toContain("Still open:");
  });

  it("returns an empty array when revision has no issues", () => {
    const rev: RevisionRecord = {
      revision: 1,
      issues: [],
      fixedAreas: [],
      timestamp: new Date(0).toISOString(),
    };
    expect(buildRevisionAreaDiffs(rev, [], true)).toEqual([]);
  });
});
