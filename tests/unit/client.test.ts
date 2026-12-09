import { afterEach, describe, expect, it, vi } from "vitest";
import {
  agentRunReducer,
  formatAreasLabel,
  INITIAL_RUN_STATE,
  type AgentRunState,
} from "@/lib/client/agentRun";
import { parseSseMessage, postAndStreamEvents } from "@/lib/client/sseStream";
import {
  appendRequirement,
  budgetPerGuest,
  defaultEventDate,
  preparationHint,
  validateEventForm,
  type EventFormValues,
} from "@/lib/client/eventForm";
import { buildDemoBudget, buildDemoChecklist, buildDemoSchedule } from "@/lib/agents/demo";
import { EventInputSchema, type FinalPlan, type StreamEvent } from "@/lib/schemas/event";

const input = EventInputSchema.parse({
  eventType: "Product Launch",
  date: "2099-06-01",
  budget: 100000,
  guests: 80,
});

const plan: FinalPlan = {
  input,
  mastermindSummary: "Split into three workstreams.",
  tasks: [],
  schedule: buildDemoSchedule(input, true).slots,
  budget: buildDemoBudget(input, true),
  checklist: buildDemoChecklist(input).items,
  revisions: [],
  devilAdvocateSummary: "All good.",
  approved: true,
  unresolvedIssues: [],
  isDemoMode: true,
  refinements: [],
};

const apply = (events: StreamEvent[], isRefinement = false, start = INITIAL_RUN_STATE) =>
  events.reduce<AgentRunState>(
    (state, event) => agentRunReducer(state, { type: "event", event, isRefinement }),
    start
  );

describe("agentRunReducer", () => {
  it("marks an agent as working and announces Mastermind's start", () => {
    const state = apply([
      { type: "agent_start", agent: "mastermind", revision: 0, status: "Splitting the brief" },
    ]);
    expect(state.agents.mastermind).toEqual({
      statusText: "Splitting the brief",
      stateLabel: "WORKING",
    });
    expect(state.announcement).toMatch(/Mastermind started/);
  });

  it("announces a Workhorse revision with the sections it fixes", () => {
    const state = apply([
      {
        type: "agent_start",
        agent: "workhorse",
        revision: 1,
        status: "Fixing",
        areas: ["budget"],
      },
    ]);
    expect(state.activeRevision).toBe(1);
    expect(state.announcement).toBe("Workhorse started Revision 1 on budget.");
  });

  it("keeps a send-back verdict when Devil's Advocate then reports done", () => {
    const state = apply([
      {
        type: "critique",
        revision: 0,
        issues: [],
        approved: false,
        sentBack: true,
        summary: "Over budget",
      },
      { type: "agent_done", agent: "devils_advocate", revision: 0, status: "Sent back" },
    ]);
    expect(state.agents.devils_advocate.stateLabel).toBe("SENT BACK");
    expect(state.trail).toEqual(["devils advocate (rev 0): Sent back"]);
  });

  it("labels approved and needs-review critiques", () => {
    const base = { type: "critique" as const, revision: 0, issues: [], summary: "s" };
    expect(
      apply([{ ...base, approved: true, sentBack: false }]).agents.devils_advocate.stateLabel
    ).toBe("APPROVED");
    expect(
      apply([{ ...base, approved: false, sentBack: false }]).agents.devils_advocate.stateLabel
    ).toBe("NEEDS REVIEW");
  });

  it("records send-backs in the trail and takes demo mode and cache from the result", () => {
    const state = apply([
      { type: "agent_done", agent: "workhorse", revision: 0, status: "ok", isDemoMode: true },
      { type: "revision", revision: 1, fixedAreas: ["schedule", "budget"] },
      { type: "complete", plan: { ...plan, approved: false }, cached: true },
    ]);
    expect(state.trail[1]).toBe("Send-back -> Revision 1 (schedule, budget)");
    expect(state.isDemoMode).toBe(true);
    expect(state.isCached).toBe(true);
    expect(state.announcement).toMatch(/unresolved issues/);
  });

  it("stops working agents on an error and words it for a refinement", () => {
    const working = apply([
      { type: "agent_start", agent: "workhorse", revision: 0, status: "Drafting" },
    ]);
    const state = apply([{ type: "error", message: "Timed out" }], true, working);
    expect(state.agents.workhorse).toEqual({ statusText: "Stopped.", stateLabel: "IDLE" });
    expect(state.announcement).toBe("Refinement failed: Timed out");
    expect(apply([{ type: "error", message: "x" }]).announcement).toBe("Error: x");
  });

  it("resets to the initial state with an optional mode and announcement", () => {
    const dirty = apply([{ type: "revision", revision: 2, fixedAreas: ["budget"] }]);
    const reset = agentRunReducer(dirty, {
      type: "reset",
      isDemoMode: true,
      announcement: "Refining",
    });
    expect(reset).toEqual({ ...INITIAL_RUN_STATE, isDemoMode: true, announcement: "Refining" });
  });

  it("formats section lists", () => {
    expect(formatAreasLabel()).toBe("all sections");
    expect(formatAreasLabel(["schedule", "checklist"])).toBe("schedule, checklist");
  });
});

describe("SSE client", () => {
  afterEach(() => vi.unstubAllGlobals());

  const sseResponse = (chunks: string[], init: ResponseInit = {}) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
        controller.close();
      },
    });
    return new Response(body, { status: 200, ...init });
  };

  it("parses a data line and ignores messages without one", () => {
    expect(parseSseMessage(': ping\ndata: {"type":"error","message":"x"}')).toEqual({
      type: "error",
      message: "x",
    });
    expect(parseSseMessage(": keep-alive")).toBeNull();
    expect(parseSseMessage("data: ")).toBeNull();
  });

  it("dispatches events split across chunks and reports a completed plan", async () => {
    const complete = `data: ${JSON.stringify({ type: "complete", plan, cached: false })}\n\n`;
    const start =
      'data: {"type":"agent_start","agent":"mastermind","revision":0,"status":"go"}\n\n';
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => sseResponse([start.slice(0, 20), start.slice(20), complete]))
    );
    const events: StreamEvent[] = [];
    const ok = await postAndStreamEvents("/api/plan", {}, new AbortController().signal, (e) =>
      events.push(e)
    );
    expect(ok).toBe(true);
    expect(events.map((e) => e.type)).toEqual(["agent_start", "complete"]);
  });

  it("returns false when the server streams an error event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => sseResponse(['data: {"type":"error","message":"Busy"}']))
    );
    const ok = await postAndStreamEvents("/x", {}, new AbortController().signal, () => {});
    expect(ok).toBe(false);
  });

  it("throws the server's message for a rejected request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "Too many requests." }, { status: 429 }))
    );
    await expect(
      postAndStreamEvents("/x", {}, new AbortController().signal, () => {})
    ).rejects.toThrow("Too many requests.");
  });

  it("throws when the stream ends before a final event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sseResponse(['data: {"type":"revision","revision":1,"fixedAreas":["budget"]}\n\n'])
      )
    );
    await expect(
      postAndStreamEvents("/x", {}, new AbortController().signal, () => {})
    ).rejects.toThrow(/connection closed/);
  });
});

describe("event form helpers", () => {
  const values: EventFormValues = {
    eventType: "Product Launch",
    date: "2099-06-01",
    budget: "250000",
    currency: "INR",
    guests: "120",
    startTime: "18:00",
    location: "",
    requirements: "",
  };

  it("accepts a valid brief and converts the numbers", () => {
    const result = validateEventForm(values, "2099-01-01");
    expect(result.ok && result.input).toMatchObject({ budget: 250000, guests: 120 });
  });

  it("returns the first error of each invalid field", () => {
    const result = validateEventForm({ ...values, budget: "5", guests: "0" }, "2099-01-01");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.budget).toMatch(/at least 100/);
      expect(result.errors.guests).toMatch(/At least 1 guest/);
      expect(result.errors.date).toBeUndefined();
    }
  });

  it("rejects a date that is past in the visitor's own calendar", () => {
    const result = validateEventForm({ ...values, date: "2099-06-01" }, "2099-06-02");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.date).toBe("Event date cannot be in the past.");
  });

  it("describes the preparation time", () => {
    expect(preparationHint(null)).toBe("Pick the event day.");
    expect(preparationHint(-1)).toBe("This date has passed.");
    expect(preparationHint(0)).toMatch(/today/);
    expect(preparationHint(1)).toBe("1 day to prepare");
    expect(preparationHint(21)).toBe("21 days to prepare");
  });

  it("estimates the budget per guest only for usable numbers", () => {
    expect(budgetPerGuest("250000", "120")).toBe(2083);
    expect(budgetPerGuest("", "120")).toBeNull();
    expect(budgetPerGuest("1000", "0")).toBeNull();
  });

  it("appends requirements once and within the length limit", () => {
    expect(appendRequirement("", "No alcohol")).toBe("No alcohol");
    expect(appendRequirement("Vegan,", "No alcohol")).toBe("Vegan, No alcohol");
    expect(appendRequirement("no alcohol please", "No alcohol")).toBe("no alcohol please");
    expect(appendRequirement("x".repeat(299), "Live music")).toHaveLength(300);
  });

  it("suggests a date three weeks ahead", () => {
    expect(defaultEventDate(new Date(2099, 0, 1))).toBe("2099-01-22");
  });
});
