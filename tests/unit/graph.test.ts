import { describe, expect, it, vi } from "vitest";
import { END } from "@langchain/langgraph";
import {
  ensureUniqueChecklistIds,
  MAX_REVISIONS,
  routeAfterCritique,
  runAgentTrioGraph,
  shouldSendBack,
} from "@/lib/agents/graph";
import { LlmTimeoutError, repairAndParseJson, type StructuredInvoker } from "@/lib/agents/llm";
import { BudgetOutputSchema, type EventInput, type StreamEvent } from "@/lib/schemas/event";
import type { z } from "zod";
import {
  buildDemoMastermind,
  buildDemoChecklist,
  buildDemoSchedule,
  buildDemoBudget,
  createDemoInvoker,
} from "@/lib/agents/demo";
import { itemAt } from "@/tests/fixtures/itemAt";

describe("routeAfterCritique / shouldSendBack", () => {
  it("routes back to workhorse only when a send-back was decided", () => {
    expect(routeAfterCritique({ sendBack: true })).toBe("workhorse");
    expect(routeAfterCritique({ sendBack: false })).toBe(END);
  });

  it("sends back unapproved drafts with issues until MAX_REVISIONS revisions have run", () => {
    expect(MAX_REVISIONS).toBe(2);
    expect(shouldSendBack(false, 1, 0)).toBe(true);
    expect(shouldSendBack(false, 1, 1)).toBe(true);
    expect(shouldSendBack(false, 1, 2)).toBe(false);
  });

  it("never sends back approved drafts or drafts without actionable issues", () => {
    expect(shouldSendBack(true, 0, 0)).toBe(false);
    expect(shouldSendBack(false, 0, 0)).toBe(false);
  });
});

describe("ensureUniqueChecklistIds", () => {
  it("renames repeated ids and keeps unique ones untouched", () => {
    const base = buildDemoChecklist({
      eventType: "Gala",
      date: "2099-01-01",
      budget: 1000,
      currency: "INR",
      guests: 10,
      startTime: "18:00",
      location: "",
      requirements: "",
    }).items;
    const first = itemAt(base, 0);
    const items = [
      first,
      { ...itemAt(base, 1), id: first.id },
      { ...itemAt(base, 2), id: first.id },
    ];
    const ids = ensureUniqueChecklistIds(items).map((i) => i.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe(first.id);
  });
});

describe("runAgentTrioGraph with mocked ChatGroq invoker", () => {
  const sampleInput: EventInput = {
    eventType: "Product Launch",
    date: "2099-08-20",
    budget: 200000,
    currency: "INR",
    guests: 100,
    startTime: "18:00",
    location: "",
    requirements: "",
  };

  it("sends ONLY affected areas back to Workhorse and resolves on Revision 1", async () => {
    const checklistSpy = vi.fn(() => buildDemoChecklist(sampleInput));
    let budgetCalls = 0;

    const mockInvoker: StructuredInvoker = {
      async invokeStructured<T>(
        _schema: unknown,
        messages: { system: string; user: string }
      ): Promise<T> {
        if (messages.system.includes("Mastermind")) {
          return buildDemoMastermind(sampleInput) as T;
        }
        if (messages.system.includes("Schedule specialist")) {
          // Always valid schedule
          return buildDemoSchedule(sampleInput, true) as T;
        }
        if (messages.system.includes("Budget specialist")) {
          budgetCalls += 1;
          // First call overspends; second call fixes
          return buildDemoBudget(sampleInput, budgetCalls > 1) as T;
        }
        if (messages.system.includes("Checklist specialist")) {
          return checklistSpy() as T;
        }
        if (messages.system.includes("Devil's Advocate")) {
          const payload = JSON.parse(messages.user) as { validatorIssues: unknown[] };
          if (payload.validatorIssues.length > 0) {
            return {
              status: "revise",
              summary: "Budget overspent; returning budget only.",
              issues: payload.validatorIssues,
            } as T;
          }
          return {
            status: "approved",
            summary: "Approved after revision.",
            issues: [],
          } as T;
        }
        throw new Error("Unexpected prompt");
      },
    };

    const events: StreamEvent[] = [];
    const plan = await runAgentTrioGraph(sampleInput, {
      invoker: mockInvoker,
      emit: (evt) => events.push(evt),
    });

    // Checklist should only be generated ONCE (not re-run during budget-only revision)
    expect(checklistSpy).toHaveBeenCalledTimes(1);
    expect(budgetCalls).toBe(2);
    expect(plan.revisions).toHaveLength(1);
    expect(plan.revisions[0]?.fixedAreas).toEqual(["budget"]);
    expect(plan.isDemoMode).toBe(false);
    expect(plan.approved).toBe(true);
    expect(plan.unresolvedIssues).toEqual([]);
    expect(events.some((e) => e.type === "revision")).toBe(true);
  });

  it("runs exactly MAX_REVISIONS revisions, then returns the plan as unapproved with open issues", async () => {
    const demo = createDemoInvoker(sampleInput);
    let budgetCalls = 0;
    const alwaysOverspends: StructuredInvoker = {
      async invokeStructured<T>(
        schema: z.ZodType<T>,
        messages: { system: string; user: string }
      ): Promise<T> {
        if (messages.system.includes("Budget specialist")) {
          budgetCalls += 1;
          return {
            items: [
              { category: "Venue", amount: 150000, percentage: 75, rationale: "Hall" },
              { category: "Catering", amount: 90000, percentage: 45, rationale: "Food" },
              { category: "Contingency", amount: 20000, percentage: 10, rationale: "Buffer" },
            ],
            contingencyNote: "Over budget",
          } as T;
        }
        return demo.invokeStructured(schema, messages);
      },
    };

    const events: StreamEvent[] = [];
    const plan = await runAgentTrioGraph(sampleInput, {
      invoker: alwaysOverspends,
      emit: (evt) => events.push(evt),
    });

    // First draft + 2 revisions
    expect(budgetCalls).toBe(1 + MAX_REVISIONS);
    expect(plan.revisions.map((r) => r.revision)).toEqual([1, 2]);
    expect(events.filter((e) => e.type === "revision").map((e) => e.revision)).toEqual([1, 2]);
    expect(plan.approved).toBe(false);
    expect(plan.unresolvedIssues.some((i) => i.area === "budget")).toBe(true);

    const critiques = events.filter((e) => e.type === "critique");
    expect(critiques.map((e) => e.type === "critique" && e.sentBack)).toEqual([true, true, false]);
  });

  it("returns the last reviewed live draft, unapproved, when a revision round times out", async () => {
    const demo = createDemoInvoker(sampleInput);
    let workhorseCalls = 0;
    const timesOutOnRevision: StructuredInvoker = {
      async invokeStructured<T>(
        schema: z.ZodType<T>,
        messages: { system: string; user: string }
      ): Promise<T> {
        if (messages.system.includes("Workhorse") && messages.user.includes("FIX THESE")) {
          workhorseCalls += 1;
          throw new LlmTimeoutError("LLM request timed out after 4454ms");
        }
        return demo.invokeStructured(schema, messages);
      },
    };

    const plan = await runAgentTrioGraph(sampleInput, { invoker: timesOutOnRevision });

    expect(workhorseCalls).toBeGreaterThan(0);
    expect(plan.isDemoMode).toBe(false);
    expect(plan.approved).toBe(false);
    expect(plan.schedule.length).toBeGreaterThan(0);
    expect(plan.unresolvedIssues.length).toBeGreaterThan(0);
  });

  it("stops before running when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("Client disconnected."));
    await expect(
      runAgentTrioGraph(sampleInput, { forceDemo: true, signal: controller.signal })
    ).rejects.toThrow();
  });

  it("runs deterministic demo mode with real send-back loop", async () => {
    const events: StreamEvent[] = [];
    const plan = await runAgentTrioGraph(sampleInput, {
      forceDemo: true,
      emit: (evt) => events.push(evt),
    });

    expect(plan.isDemoMode).toBe(true);
    expect(plan.approved).toBe(true);
    expect(plan.revisions).toHaveLength(1);
    expect(plan.revisions[0]?.fixedAreas).toContain("schedule");
    expect(plan.revisions[0]?.fixedAreas).toContain("budget");
    expect(events.some((e) => e.type === "critique" && !e.approved)).toBe(true);
    expect(events.some((e) => e.type === "critique" && e.approved)).toBe(true);
  });

  it("triggers schedule, budget, and checklist send-back in demo mode for the stress-test brief", async () => {
    const stressPlan = await runAgentTrioGraph(
      {
        eventType: "Stress Test Gala",
        date: "2099-08-20",
        budget: 120000,
        currency: "INR",
        guests: 250,
        startTime: "21:00",
        location: "Pune",
        requirements: "vegetarian options, wheelchair access",
      },
      { forceDemo: true }
    );

    expect(stressPlan.isDemoMode).toBe(true);
    expect(stressPlan.approved).toBe(true);
    expect(stressPlan.revisions).toHaveLength(1);
    expect(stressPlan.revisions[0]?.fixedAreas).toEqual(
      expect.arrayContaining(["schedule", "budget", "checklist"])
    );
  });
});

describe("repairAndParseJson", () => {
  it("extracts JSON from markdown fences and strips trailing commas", () => {
    const raw = `Here is the budget:\n\`\`\`json\n{
      "items": [
        { "category": "Venue", "amount": 5000, "percentage": 50, "rationale": "Space", },
        { "category": "Reserve", "amount": 5000, "percentage": 50, "rationale": "Buffer", },
      ],
      "contingencyNote": "Balanced",
    }\n\`\`\``;
    const parsed = repairAndParseJson(raw, BudgetOutputSchema);
    expect(parsed.items).toHaveLength(2);
  });
});
