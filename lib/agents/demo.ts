import type { DevilsAdvocateOutput, EventInput, RefineRouting } from "@/lib/schemas/event";
import type { StructuredInvoker } from "@/lib/agents/llm";
import {
  buildDemoBudget,
  buildDemoChecklist,
  buildDemoMastermind,
  buildDemoSchedule,
} from "@/lib/agents/demoDrafts";

export {
  buildDemoBudget,
  buildDemoChecklist,
  buildDemoMastermind,
  buildDemoSchedule,
} from "@/lib/agents/demoDrafts";

/**
 * Deterministic stand-in for Mastermind's routing of a change request: picks sections by
 * keyword and reads a new guest count ("150 guests") if one is given.
 */
export function buildDemoRefineRouting(instruction: string): RefineRouting {
  const text = instruction.toLowerCase();
  const guestsMatch = text.match(/(\d{1,5})\s*(?:guests|people|attendees|pax)/);
  const guests = guestsMatch ? Number(guestsMatch[1]) : undefined;

  const areas = new Set<RefineRouting["changes"][number]["area"]>();
  if (/time|start|end|schedule|slot|earlier|later|dinner|lunch|music|speech|am\b|pm\b/.test(text)) {
    areas.add("schedule");
  }
  if (/budget|cost|price|cheap|spend|cut|save|money|\d+\s*%/.test(text)) areas.add("budget");
  if (/task|checklist|remind|book|order|vendor|buy|arrange/.test(text)) areas.add("checklist");
  if (guests !== undefined || areas.size === 0) {
    areas.add("schedule").add("budget").add("checklist");
  }

  return {
    summary: `Demo Mode routing: applying "${instruction.slice(0, 80)}" to ${Array.from(areas).join(", ")}.`,
    changes: Array.from(areas).map((area) => ({
      area,
      instruction: `Apply the change: ${instruction}`,
    })),
    briefChanges: guests !== undefined && guests >= 1 && guests <= 10_000 ? { guests } : undefined,
  };
}

/**
 * Creates a deterministic StructuredInvoker for Demo Mode and tests. It recognises each
 * agent by its system prompt and returns a realistic draft; the first schedule and budget
 * drafts contain deliberate flaws, so Devil's Advocate shows a real send-back.
 */
export function createDemoInvoker(initialInput: EventInput): StructuredInvoker {
  let input = initialInput;
  let scheduleCalls = 0;
  let budgetCalls = 0;
  let checklistCalls = 0;

  return {
    async invokeStructured<T>(
      _schema: unknown,
      messages: { system: string; user: string }
    ): Promise<T> {
      const sys = messages.system;
      const hasCritique = messages.user.includes("FIX THESE CRITIQUE ISSUES");

      if (sys.includes("wants a change to a finished plan")) {
        const match = messages.user.match(/field="changeRequest">([^<]*)</);
        const routing = buildDemoRefineRouting(match?.[1] ?? "");
        if (routing.briefChanges?.guests) input = { ...input, guests: routing.briefChanges.guests };
        return routing as T;
      }
      if (sys.includes("Mastermind")) {
        return buildDemoMastermind(input) as T;
      }
      if (sys.includes("Schedule specialist")) {
        scheduleCalls += 1;
        return buildDemoSchedule(input, hasCritique || scheduleCalls > 1) as T;
      }
      if (sys.includes("Budget specialist")) {
        budgetCalls += 1;
        return buildDemoBudget(input, hasCritique || budgetCalls > 1) as T;
      }
      if (sys.includes("Checklist specialist")) {
        checklistCalls += 1;
        return buildDemoChecklist(input, hasCritique || checklistCalls > 1) as T;
      }
      if (sys.includes("Devil's Advocate")) {
        const parsed = JSON.parse(messages.user) as {
          validatorIssues: DevilsAdvocateOutput["issues"];
        };
        if (parsed.validatorIssues.length > 0) {
          return {
            status: "revise",
            summary: `Found ${parsed.validatorIssues.length} blocking issue(s) across ${Array.from(new Set(parsed.validatorIssues.map((i) => i.area))).join(", ")}. Sending affected sections back to Workhorse.`,
            issues: parsed.validatorIssues,
          } satisfies DevilsAdvocateOutput as T;
        }
        return {
          status: "approved",
          summary:
            "All guardrails passed: zero schedule overlaps, budget balanced with 8% contingency, and checklist scaled to guest count.",
          issues: [],
        } satisfies DevilsAdvocateOutput as T;
      }

      throw new Error("Unknown agent prompt in demo invoker");
    },
  };
}
