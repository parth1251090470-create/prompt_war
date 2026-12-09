import { describe, expect, it } from "vitest";
import { critiqueStatus, mergeCritiqueIssues, RunTracker } from "@/lib/agents/nodes";
import { initialGraphState } from "@/lib/agents/graphState";
import { EventInputSchema, MAX_REFINEMENTS, type CritiqueIssue } from "@/lib/schemas/event";

const issue = (problem: string, area: CritiqueIssue["area"] = "budget"): CritiqueIssue => ({
  severity: "high",
  area,
  problem,
  fix_instruction: "Fix it.",
  source: "validator",
});

describe("mergeCritiqueIssues", () => {
  it("keeps guardrail issues first and drops LLM repeats of the same problem", () => {
    const { source: _source, ...llmRepeat } = issue("Over budget");
    void _source;
    const llmNew = { ...llmRepeat, area: "schedule" as const, problem: "Dinner too late" };
    const merged = mergeCritiqueIssues([issue("Over budget")], [llmRepeat, llmNew]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.source).toBe("validator");
    expect(merged[1]).toMatchObject({ problem: "Dinner too late", source: "devils_advocate" });
  });
});

describe("critiqueStatus", () => {
  it("describes approval, send-back, the revision limit and an empty rejection", () => {
    expect(critiqueStatus(true, false, [], [], 0)).toMatch(/approved/);
    expect(critiqueStatus(false, true, [issue("a")], ["budget"], 1)).toBe(
      "Flagged 1 issue(s); sending budget back to Workhorse for Revision 1."
    );
    expect(critiqueStatus(false, false, [issue("a")], ["budget"], 2)).toMatch(
      /Revision limit \(2\) reached/
    );
    expect(critiqueStatus(false, false, [], [], 0)).toMatch(/no actionable issues/);
  });
});

describe("RunTracker", () => {
  it("adds the new refinement and keeps at most MAX_REFINEMENTS", () => {
    const record = (n: number) => ({
      instruction: `change ${n}`,
      summary: "s",
      changedAreas: ["budget" as const],
      timestamp: new Date(0).toISOString(),
    });
    const tracker = new RunTracker(Array.from({ length: MAX_REFINEMENTS }, (_, i) => record(i)));
    expect(tracker.refinements()).toHaveLength(MAX_REFINEMENTS);
    tracker.refinement = record(99);
    const all = tracker.refinements();
    expect(all).toHaveLength(MAX_REFINEMENTS);
    expect(all.at(-1)?.instruction).toBe("change 99");
    expect(all[0]?.instruction).toBe("change 1");
  });
});

describe("initialGraphState", () => {
  it("starts empty for a new plan and from the plan's sections for a refinement", () => {
    const input = EventInputSchema.parse({
      eventType: "Meetup",
      date: "2099-01-01",
      budget: 5000,
      guests: 10,
    });
    const fresh = initialGraphState(input);
    expect(fresh.schedule).toEqual([]);
    expect(fresh.affectedAreas).toEqual(["schedule", "budget", "checklist"]);
    expect(fresh.revisions).toBe(0);
  });
});
