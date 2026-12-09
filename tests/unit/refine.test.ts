import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import type { z } from "zod";
import { POST } from "@/app/api/plan/refine/route";
import {
  applyBriefChanges,
  RefinementNotApplicableError,
  refinementIssues,
  runAgentTrioGraph,
  runRefinement,
} from "@/lib/agents/graph";
import { buildDemoRefineRouting, createDemoInvoker } from "@/lib/agents/demo";
import type { StructuredInvoker } from "@/lib/agents/llm";
import { clearRateLimitStore } from "@/lib/security/rateLimit";
import {
  EventInputSchema,
  FinalPlanSchema,
  type FinalPlan,
  type StreamEvent,
} from "@/lib/schemas/event";

const input = EventInputSchema.parse({
  eventType: "Team Offsite",
  date: "2099-06-01",
  budget: 200000,
  currency: "INR",
  guests: 60,
  startTime: "18:00",
  location: "Pune",
  requirements: "vegetarian options",
});

let basePlan: FinalPlan;

beforeEach(async () => {
  basePlan ??= await runAgentTrioGraph(input, { forceDemo: true });
});

describe("refinement routing", () => {
  it("applies valid brief changes and ignores invalid ones", () => {
    expect(applyBriefChanges(input, { guests: 150 }).guests).toBe(150);
    expect(applyBriefChanges(input, { startTime: "25:99" })).toEqual(input);
    expect(applyBriefChanges(input, undefined)).toBe(input);
  });

  it("adds every section a brief change affects, even if Mastermind left it out", () => {
    const after = applyBriefChanges(input, { guests: 150 });
    const issues = refinementIssues(
      { summary: "More guests", changes: [{ area: "budget", instruction: "Rescale costs" }] },
      input,
      after,
      "150 guests now"
    );
    expect(issues.map((i) => i.area)).toEqual(["schedule", "budget", "checklist"]);
    expect(issues.find((i) => i.area === "budget")?.fix_instruction).toBe("Rescale costs");
    expect(issues.every((i) => i.source === "user")).toBe(true);
  });

  it("demo routing reads a new guest count and picks sections by keyword", () => {
    expect(buildDemoRefineRouting("We now expect 150 guests").briefChanges).toEqual({
      guests: 150,
    });
    expect(buildDemoRefineRouting("Cut the budget by 15%").changes.map((c) => c.area)).toEqual([
      "budget",
    ]);
  });
});

describe("runRefinement", () => {
  it("updates the brief, records the change, and re-reviews the plan", async () => {
    const events: StreamEvent[] = [];
    const refined = await runRefinement(basePlan, "We now expect 150 guests", {
      forceDemo: true,
      emit: (e) => events.push(e),
    });

    expect(refined.input.guests).toBe(150);
    expect(refined.refinements).toHaveLength(1);
    expect(refined.refinements[0]?.changedAreas).toEqual(["schedule", "budget", "checklist"]);
    expect(events.some((e) => e.type === "critique")).toBe(true);
    expect(FinalPlanSchema.safeParse(JSON.parse(JSON.stringify(refined))).success).toBe(true);
  });

  it("gives Workhorse the current draft of only the sections it must change", async () => {
    const demo = createDemoInvoker(input);
    const workhorseUsers: Record<string, string> = {};
    const recording: StructuredInvoker = {
      async invokeStructured<T>(
        schema: z.ZodType<T>,
        messages: { system: string; user: string }
      ): Promise<T> {
        const role = messages.system.match(/Workhorse \((\w+) specialist\)/)?.[1];
        if (role) workhorseUsers[role] ??= messages.user;
        return demo.invokeStructured(schema, messages);
      },
    };

    await runRefinement(basePlan, "Cut the budget by 15%", { invoker: recording });

    expect(Object.keys(workhorseUsers)).toEqual(["Budget"]);
    expect(workhorseUsers.Budget).toContain("<current_draft>");
    expect(workhorseUsers.Budget).toContain("Cut the budget by 15%");
  });

  it("fails without changing anything when the request does not apply to the plan", async () => {
    const nothingToDo: StructuredInvoker = {
      async invokeStructured<T>(): Promise<T> {
        return { summary: "That request is not about this event.", changes: [] } as T;
      },
    };
    await expect(
      runRefinement(basePlan, "What is the weather on Mars?", { invoker: nothingToDo })
    ).rejects.toBeInstanceOf(RefinementNotApplicableError);
  });
});

describe("POST /api/plan/refine (Demo Mode)", () => {
  beforeEach(() => vi.stubEnv("GROQ_API_KEY", ""));
  afterEach(() => {
    vi.unstubAllEnvs();
    clearRateLimitStore();
  });

  const request = (body: unknown) =>
    new Request("http://localhost/api/plan/refine", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify(body),
    }) as unknown as NextRequest;

  it("streams the refined plan", async () => {
    const res = await POST(
      request({ plan: basePlan, instruction: "Move dinner 30 minutes later" })
    );
    const events = (await res.text())
      .split("\n\n")
      .filter((c) => c.startsWith("data: "))
      .map((c) => JSON.parse(c.slice(6)) as StreamEvent);
    const last = events.at(-1);
    expect(last?.type).toBe("complete");
    expect(last?.type === "complete" && last.plan.refinements).toHaveLength(1);
  });

  it("rejects a missing or too-short change with 400", async () => {
    const res = await POST(request({ plan: basePlan, instruction: "a" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/few words/);
  });

  it("explains when the plan's event date has passed", async () => {
    const stale = { ...basePlan, input: { ...basePlan.input, date: "2020-01-01" } };
    const res = await POST(request({ plan: stale, instruction: "Add a photo booth" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/date has passed/);
  });
});

describe("request body limits", () => {
  afterEach(() => clearRateLimitStore());

  it("rejects an oversized body even when it is streamed without Content-Length", async () => {
    const big = new TextEncoder().encode(JSON.stringify({ instruction: "a".repeat(300_000) }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < big.length; i += 16_384) controller.enqueue(big.slice(i, i + 16_384));
        controller.close();
      },
    });
    const req = new Request("http://localhost/api/plan/refine", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.77" },
      body: stream,
      duplex: "half",
    } as RequestInit) as unknown as NextRequest;
    expect((await POST(req)).status).toBe(413);
  });
});

describe("fixes found in review", () => {
  it("accepts Groq strict-mode output where unchanged brief fields are null", async () => {
    const { RefineRoutingSchema } = await import("@/lib/schemas/event");
    const routing = RefineRoutingSchema.parse({
      summary: "More guests",
      changes: [{ area: "budget", instruction: "Rescale" }],
      briefChanges: {
        guests: 150,
        budget: null,
        startTime: null,
        location: null,
        requirements: null,
      },
    });
    expect(applyBriefChanges(input, routing.briefChanges)).toMatchObject({
      guests: 150,
      budget: input.budget,
      location: input.location,
    });
    expect(
      RefineRoutingSchema.parse({ summary: "x", changes: [], briefChanges: null }).briefChanges
    ).toBeNull();
  });

  it("keeps at most 20 applied changes so the saved plan stays valid", async () => {
    const { MAX_REFINEMENTS } = await import("@/lib/schemas/event");
    const full: FinalPlan = {
      ...basePlan,
      refinements: Array.from({ length: MAX_REFINEMENTS }, (_, i) => ({
        instruction: `change ${i}`,
        summary: "",
        changedAreas: ["budget"],
        timestamp: new Date(0).toISOString(),
      })),
    };
    const refined = await runRefinement(full, "Cut the budget by 10%", { forceDemo: true });
    expect(refined.refinements).toHaveLength(MAX_REFINEMENTS);
    expect(refined.refinements.at(-1)?.instruction).toBe("Cut the budget by 10%");
    expect(FinalPlanSchema.safeParse(JSON.parse(JSON.stringify(refined))).success).toBe(true);
  });

  it("drops Mastermind's old assignments when the brief changes", async () => {
    const demo = createDemoInvoker(input);
    let budgetPrompt = "";
    const recording: StructuredInvoker = {
      async invokeStructured<T>(
        schema: z.ZodType<T>,
        messages: { system: string; user: string }
      ): Promise<T> {
        if (messages.system.includes("Budget specialist")) budgetPrompt ||= messages.user;
        return demo.invokeStructured(schema, messages);
      },
    };
    const refined = await runRefinement(basePlan, "We now expect 150 guests", {
      invoker: recording,
    });
    expect(budgetPrompt).not.toContain("Mastermind assignment");
    expect(refined.tasks).toEqual([]);
  });
});
