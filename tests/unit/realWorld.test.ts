import { describe, expect, it } from "vitest";
import {
  addMinutesToTime,
  daysBetween,
  formatDisplayDate,
  shiftDate,
  timeToMinutes,
} from "@/lib/dates";
import { buildPlanIcs, escapeText, foldLine } from "@/lib/export/ics";
import {
  DEFAULT_AGENT_MODELS,
  modelCandidates,
  reasoningEffortFor,
  resolveAgentModels,
} from "@/lib/agents/models";
import { buildDemoChecklist, buildDemoSchedule } from "@/lib/agents/demo";
import { runAgentTrioGraph } from "@/lib/agents/graph";
import { validateSchedule } from "@/lib/validators/schedule";
import { validateChecklist } from "@/lib/validators/checklist";
import { getPlanId } from "@/lib/planStorage";
import {
  EventInputSchema,
  getDaysUntilEvent,
  getTodayDateString,
  type EventInput,
  type FinalPlan,
} from "@/lib/schemas/event";

const inDays = (n: number) => shiftDate(getTodayDateString(), n);

const baseInput: EventInput = {
  eventType: "Product Launch",
  date: "2099-03-10",
  budget: 300000,
  currency: "INR",
  guests: 150,
  startTime: "18:00",
  location: "Pune",
  requirements: "",
};

describe("dates", () => {
  it("counts and shifts calendar days across month and year ends", () => {
    expect(daysBetween("2026-12-25", "2027-01-08")).toBe(14);
    expect(daysBetween("2027-01-08", "2026-12-25")).toBe(-14);
    expect(shiftDate("2027-03-01", -1)).toBe("2027-02-28");
    expect(shiftDate("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("adds minutes to HH:MM with midnight wrap-around", () => {
    expect(addMinutesToTime("23:30", 45)).toBe("00:15");
    expect(addMinutesToTime("00:30", -60)).toBe("23:30");
    expect(timeToMinutes("18:45")).toBe(1125);
  });

  it("formats display dates without time-zone drift", () => {
    expect(formatDisplayDate("2027-01-08")).toBe("Fri, 8 Jan 2027");
  });
});

describe("event input", () => {
  it("defaults the optional real-world fields", () => {
    const parsed = EventInputSchema.parse({
      eventType: "Gala",
      date: "2099-01-01",
      budget: 1000,
      guests: 10,
    });
    expect(parsed.startTime).toBe("18:00");
    expect(parsed.location).toBe("");
    expect(parsed.requirements).toBe("");
  });

  it("rejects invalid arrival times and over-long requirements", () => {
    const bad = EventInputSchema.safeParse({
      ...baseInput,
      startTime: "25:00",
      requirements: "x".repeat(301),
    });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      const fields = bad.error.flatten().fieldErrors;
      expect(fields.startTime).toBeDefined();
      expect(fields.requirements).toBeDefined();
    }
  });
});

describe("agent model routing", () => {
  it("spreads agents across two models by default", () => {
    const models = resolveAgentModels({});
    expect(models).toEqual(DEFAULT_AGENT_MODELS);
    expect(new Set(Object.values(models)).size).toBe(2);
  });

  it("lets GROQ_MODEL pin every agent, and per-role variables override it", () => {
    const models = resolveAgentModels({
      GROQ_MODEL: "openai/gpt-oss-120b",
      GROQ_MODEL_BUDGET: "qwen/qwen3.8-27b",
    });
    expect(models.budget).toBe("qwen/qwen3.8-27b");
    expect(models.schedule).toBe("openai/gpt-oss-120b");
    expect(models.devils_advocate).toBe("openai/gpt-oss-120b");
  });

  it("uses low reasoning effort only for gpt-oss models", () => {
    expect(reasoningEffortFor("openai/gpt-oss-20b")).toBe("low");
    expect(reasoningEffortFor("qwen/qwen3.8-27b")).toBeUndefined();
  });
});

describe("demo plan follows the brief", () => {
  it("anchors the run-of-show on the arrival time, including after midnight", () => {
    for (const startTime of ["18:00", "23:30", "00:30"]) {
      const input = { ...baseInput, startTime };
      const fixed = buildDemoSchedule(input, true).slots;
      expect(fixed[1]?.startTime).toBe(startTime);
      expect(validateSchedule(fixed)).toEqual([]);
      // The draft keeps its deliberate overlap so the send-back loop still runs
      expect(validateSchedule(buildDemoSchedule(input, false).slots)).toHaveLength(1);
    }
  });

  it("keeps every deadline reachable for an event only days away", () => {
    const input = { ...baseInput, date: inDays(2) };
    const items = buildDemoChecklist(input).items;
    expect(Math.max(...items.map((i) => i.dueDaysBefore))).toBeLessThanOrEqual(2);
    expect(validateChecklist(items, input.guests, getDaysUntilEvent(input.date))).toEqual([]);
  });

  it("adds a checklist item for special requirements", () => {
    const items = buildDemoChecklist({ ...baseInput, requirements: "Halal menu" }).items;
    expect(items.some((i) => i.task.includes("Halal menu"))).toBe(true);
  });

  it("produces an approved plan for an event two days away", async () => {
    const plan = await runAgentTrioGraph(
      { ...baseInput, date: inDays(2), requirements: "Wheelchair access" },
      { forceDemo: true }
    );
    expect(plan.approved).toBe(true);
    expect(plan.unresolvedIssues).toEqual([]);
  });
});

describe("calendar export (.ics)", () => {
  const plan: FinalPlan = {
    input: { ...baseInput, date: "2099-03-10", startTime: "23:30", location: "Pune, MH" },
    mastermindSummary: "",
    tasks: [],
    schedule: buildDemoSchedule({ ...baseInput, startTime: "23:30" }, true).slots,
    budget: { items: [], contingencyNote: "" },
    checklist: buildDemoChecklist(baseInput).items,
    revisions: [],
    devilAdvocateSummary: "",
    approved: true,
    unresolvedIssues: [],
    isDemoMode: true,
    refinements: [],
  };

  const ics = buildPlanIcs(plan, "abc123", new Date("2026-12-09T10:00:00Z"));
  const unfolded = ics.replace(/\r\n /g, "");

  it("is a CRLF-delimited calendar with one event per task and per slot", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(plan.checklist.length + plan.schedule.length);
    expect(ics).toContain("DTSTAMP:20261209T100000Z");
  });

  it("puts each task on its due date as an all-day event", () => {
    // Food is due 14 days before 2099-03-10
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20990224");
  });

  it("moves slots after midnight to the next calendar day", () => {
    expect(unfolded).toContain("DTSTART:20990310T223000"); // crew load-in, 23:30 - 60 min
    expect(unfolded).toContain("DTSTART:20990311T003000"); // main program after midnight
    expect(unfolded).toContain("LOCATION:Pune\\, MH");
  });

  it("keeps every line within 75 octets", () => {
    const encoder = new TextEncoder();
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("escapes text and folds long multi-byte lines without splitting characters", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const folded = foldLine(`SUMMARY:${"₹".repeat(40)}`);
    expect(folded.replace(/\r\n /g, "")).toBe(`SUMMARY:${"₹".repeat(40)}`);
  });
});

describe("getPlanId", () => {
  it("is stable for the same plan and differs for another brief", () => {
    const plan = {
      input: baseInput,
      checklist: buildDemoChecklist(baseInput).items,
    } as unknown as FinalPlan;
    const other = { ...plan, input: { ...baseInput, guests: 151 } } as FinalPlan;
    expect(getPlanId(plan)).toBe(getPlanId(plan));
    expect(getPlanId(plan)).not.toBe(getPlanId(other));
  });
});

describe("modelCandidates", () => {
  it("puts the role's model first, then the other defaults", () => {
    expect(modelCandidates("openai/gpt-oss-20b", {})).toEqual([
      "openai/gpt-oss-20b",
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
    ]);
  });

  it("includes Gemini only when GEMINI_API_KEY is set", () => {
    expect(modelCandidates("openai/gpt-oss-20b", { GEMINI_API_KEY: "placeholder" })).toEqual([
      "openai/gpt-oss-20b",
      "openai/gpt-oss-120b",
      "gemini:gemini-flash-lite-latest",
      "qwen/qwen3.8-27b",
    ]);
  });

  it("reads GROQ_FALLBACK_MODELS, and an empty value turns switching off", () => {
    expect(modelCandidates("a", { GROQ_FALLBACK_MODELS: " b , a,c " })).toEqual(["a", "b", "c"]);
    expect(modelCandidates("a", { GROQ_FALLBACK_MODELS: "" })).toEqual(["a"]);
  });
});

describe("saved plan round trip", () => {
  it("a Demo Mode plan with every brief field survives save and restore", async () => {
    const { runAgentTrioGraph } = await import("@/lib/agents/graph");
    const { FinalPlanSchema, EventInputSchema } = await import("@/lib/schemas/event");
    const input = EventInputSchema.parse({
      eventType: "Product Launch Evening",
      date: "2027-03-20",
      budget: 250000,
      currency: "INR",
      guests: 120,
      startTime: "17:30",
      location: "Bengaluru",
      requirements: "vegan options, wheelchair access, livestream",
    });
    const plan = await runAgentTrioGraph(input, { forceDemo: true });
    const result = FinalPlanSchema.safeParse(JSON.parse(JSON.stringify(plan)));
    expect(result.success ? [] : result.error.issues).toEqual([]);
  });
});
