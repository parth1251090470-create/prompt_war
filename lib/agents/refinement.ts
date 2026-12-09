import {
  type CritiqueArea,
  type CritiqueIssue,
  EventInputSchema,
  type EventInput,
  type RefineRouting,
} from "@/lib/schemas/event";
import { ALL_AREAS } from "@/lib/agents/graphState";

/** Longest text kept in a critique issue's problem and fix fields. */
const ISSUE_TEXT_MAX = 300;

const GENERIC_AREA_FIX = "Update this section so it fits the updated event brief above.";

type BriefChanges = NonNullable<RefineRouting["briefChanges"]>;

/** Mastermind found nothing in the change request that applies to this plan. */
export class RefinementNotApplicableError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "RefinementNotApplicableError";
  }
}

/**
 * Applies Mastermind's brief changes (guests, budget, arrival time, location,
 * requirements), keeping the original brief if the result would not be valid.
 */
export function applyBriefChanges(
  input: EventInput,
  changes: BriefChanges | null | undefined
): EventInput {
  if (!changes) return input;
  const defined = Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined && value !== null)
  );
  const parsed = EventInputSchema.safeParse({ ...input, ...defined });
  return parsed.success ? parsed.data : input;
}

/**
 * Sections a brief change always affects: guests, location and requirements touch every
 * section, the budget the budget split, and the arrival time the schedule.
 */
function areasAffectedByBrief(before: EventInput, after: EventInput): Set<CritiqueArea> {
  const areas = new Set<CritiqueArea>();
  if (
    after.guests !== before.guests ||
    after.location !== before.location ||
    after.requirements !== before.requirements
  ) {
    ALL_AREAS.forEach((area) => areas.add(area));
  }
  if (after.budget !== before.budget) areas.add("budget");
  if (after.startTime !== before.startTime) areas.add("schedule");
  return areas;
}

/**
 * Turns Mastermind's routing of a change request into fix instructions for Workhorse.
 * Sections the brief change always affects are added even if Mastermind left them out.
 */
export function refinementIssues(
  routing: RefineRouting,
  before: EventInput,
  after: EventInput,
  instruction: string
): CritiqueIssue[] {
  const fixByArea = new Map<CritiqueArea, string>();
  for (const change of routing.changes) {
    if (!fixByArea.has(change.area)) fixByArea.set(change.area, change.instruction);
  }
  for (const area of areasAffectedByBrief(before, after)) {
    if (!fixByArea.has(area)) fixByArea.set(area, GENERIC_AREA_FIX);
  }

  const problem = `Requested change: ${instruction}`.slice(0, ISSUE_TEXT_MAX);
  return ALL_AREAS.filter((area) => fixByArea.has(area)).map((area) => ({
    severity: "high" as const,
    area,
    problem,
    fix_instruction: (fixByArea.get(area) ?? "").slice(0, ISSUE_TEXT_MAX),
    source: "user" as const,
  }));
}
