import { z } from "zod";
import { daysBetween } from "@/lib/dates";

export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export const PRESET_EVENT_TYPES = [
  "Wedding Reception",
  "Tech Conference",
  "Product Launch",
  "Birthday Soiree",
  "Corporate Offsite",
  "Art Exhibition",
] as const;

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SGD: "S$",
};

/**
 * Returns today's date in YYYY-MM-DD format (local calendar).
 */
export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Whole days from today (local calendar) until the event date; 0 on the day itself.
 */
export function getDaysUntilEvent(eventDate: string, today: string = getTodayDateString()): number {
  return Math.max(0, daysBetween(today, eventDate));
}

/**
 * Returns today's date (YYYY-MM-DD) in UTC-12, the last time zone on Earth to reach
 * a new day. The server cannot know the visitor's time zone, so it only rejects a
 * date that is already in the past everywhere; the form applies the stricter
 * local-calendar check in the browser.
 */
export function getEarliestTimeZoneTodayDateString(now: Date = new Date()): string {
  return new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d
  );
}

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_START_TIME = "18:00";

/** Bounds of an event brief, shared by the schema and the form's input attributes. */
export const EVENT_INPUT_LIMITS = {
  eventTypeMin: 2,
  eventTypeMax: 80,
  budgetMin: 100,
  budgetMax: 1_000_000_000,
  guestsMin: 1,
  guestsMax: 10_000,
  locationMax: 80,
  requirementsMax: 300,
} as const;

const L = EVENT_INPUT_LIMITS;

export const EventInputSchema = z.object({
  eventType: z
    .string()
    .trim()
    .min(L.eventTypeMin, `Event type must be at least ${L.eventTypeMin} characters.`)
    .max(L.eventTypeMax, `Event type must be ${L.eventTypeMax} characters or fewer.`),
  date: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Enter a valid calendar date (YYYY-MM-DD).")
    .refine(
      (val) => val >= getEarliestTimeZoneTodayDateString(),
      "Event date cannot be in the past."
    ),
  budget: z.coerce
    .number()
    .finite("Budget must be a valid number.")
    .min(L.budgetMin, `Budget must be at least ${L.budgetMin}.`)
    .max(L.budgetMax, "Budget exceeds maximum allowed limit."),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  guests: z.coerce
    .number()
    .int("Guest count must be a whole number.")
    .min(L.guestsMin, "At least 1 guest is required.")
    .max(L.guestsMax, "Guest count cannot exceed 10,000."),
  /** When guests are expected (local time at the venue). Setup may start earlier. */
  startTime: z
    .string()
    .trim()
    .regex(TIME_24H_REGEX, "Start time must be HH:MM (24-hour).")
    .default(DEFAULT_START_TIME),
  /** City or venue; optional, used for realistic costs and logistics. */
  location: z
    .string()
    .trim()
    .max(L.locationMax, `Location must be ${L.locationMax} characters or fewer.`)
    .default(""),
  /** Dietary, accessibility, theme or other must-haves; optional. */
  requirements: z
    .string()
    .trim()
    .max(
      L.requirementsMax,
      `Special requirements must be ${L.requirementsMax} characters or fewer.`
    )
    .default(""),
});

export type EventInput = z.infer<typeof EventInputSchema>;

export const TaskAreaSchema = z.enum(["venue_timing", "schedule", "budget", "checklist"]);
export type TaskArea = z.infer<typeof TaskAreaSchema>;

export const CritiqueAreaSchema = z.enum(["schedule", "budget", "checklist"]);
export type CritiqueArea = z.infer<typeof CritiqueAreaSchema>;

export const TaskAssignmentSchema = z.object({
  id: z.string().min(1),
  area: TaskAreaSchema,
  title: z.string().min(1).max(120),
  instructions: z.string().min(1).max(600),
  constraints: z.string().min(1).max(300),
});
export type TaskAssignment = z.infer<typeof TaskAssignmentSchema>;

export const MastermindOutputSchema = z.object({
  summary: z.string().min(1).max(500),
  tasks: z.array(TaskAssignmentSchema).min(3).max(6),
});
export type MastermindOutput = z.infer<typeof MastermindOutputSchema>;

export const ScheduleSlotSchema = z.object({
  startTime: z.string().regex(TIME_24H_REGEX, "Start time must be HH:MM (24h)."),
  endTime: z.string().regex(TIME_24H_REGEX, "End time must be HH:MM (24h)."),
  title: z.string().min(1).max(120),
  owner: z.string().min(1).max(80),
  notes: z.string().min(1).max(300),
});
export type ScheduleSlot = z.infer<typeof ScheduleSlotSchema>;

export const ScheduleOutputSchema = z.object({
  slots: z.array(ScheduleSlotSchema).min(2).max(20),
});
export type ScheduleOutput = z.infer<typeof ScheduleOutputSchema>;

export const BudgetLineSchema = z.object({
  category: z.string().min(1).max(80),
  amount: z.number().nonnegative(),
  percentage: z.number().min(0).max(100),
  rationale: z.string().min(1).max(240),
});
export type BudgetLine = z.infer<typeof BudgetLineSchema>;

export const BudgetOutputSchema = z.object({
  items: z.array(BudgetLineSchema).min(2).max(15),
  contingencyNote: z.string().min(1).max(300),
});
export type BudgetOutput = z.infer<typeof BudgetOutputSchema>;

export const ChecklistCategorySchema = z.enum([
  "food",
  "seating",
  "venue",
  "logistics",
  "safety",
  "av_tech",
  "guest_exp",
]);
export type ChecklistCategory = z.infer<typeof ChecklistCategorySchema>;

export const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  category: ChecklistCategorySchema,
  task: z.string().min(1).max(200),
  quantityHint: z.string().min(1).max(100),
  /** Whole days before the event date by which the task must be done (0 = event day). */
  dueDaysBefore: z.number().int().min(0).max(365),
  priority: z.enum(["essential", "recommended"]),
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const ChecklistOutputSchema = z.object({
  items: z.array(ChecklistItemSchema).min(4).max(30),
});
export type ChecklistOutput = z.infer<typeof ChecklistOutputSchema>;

export const CritiqueIssueSchema = z.object({
  severity: z.enum(["high", "medium", "low"]),
  area: CritiqueAreaSchema,
  problem: z.string().min(1).max(300),
  fix_instruction: z.string().min(1).max(300),
  /** validator = code guardrail, devils_advocate = LLM critic, user = a requested change. */
  source: z.enum(["validator", "devils_advocate", "user"]).default("devils_advocate"),
});
export type CritiqueIssue = z.infer<typeof CritiqueIssueSchema>;

export const DevilsAdvocateOutputSchema = z.object({
  status: z.enum(["approved", "revise"]),
  summary: z.string().min(1).max(400),
  // No source field: the graph sets it. A defaulted field would become required and
  // nullable in strict JSON mode, and null fails the default.
  issues: z.array(CritiqueIssueSchema.omit({ source: true })),
});
export type DevilsAdvocateOutput = z.infer<typeof DevilsAdvocateOutputSchema>;

export const RevisionRecordSchema = z.object({
  revision: z.number().int().nonnegative(),
  issues: z.array(CritiqueIssueSchema),
  fixedAreas: z.array(CritiqueAreaSchema),
  timestamp: z.string(),
});
export type RevisionRecord = z.infer<typeof RevisionRecordSchema>;

/** How many applied changes a plan keeps in its history. */
export const MAX_REFINEMENTS = 20;

/** One change the user asked for after the plan was made ("Refine with AI"). */
export const RefinementRecordSchema = z.object({
  instruction: z.string().min(1).max(300),
  summary: z.string().max(400),
  changedAreas: z.array(CritiqueAreaSchema),
  timestamp: z.string(),
});
export type RefinementRecord = z.infer<typeof RefinementRecordSchema>;

export const FinalPlanSchema = z.object({
  input: EventInputSchema,
  mastermindSummary: z.string(),
  tasks: z.array(TaskAssignmentSchema),
  schedule: z.array(ScheduleSlotSchema),
  budget: BudgetOutputSchema,
  checklist: z.array(ChecklistItemSchema),
  revisions: z.array(RevisionRecordSchema),
  devilAdvocateSummary: z.string(),
  /** True only when every guardrail passed and Devil's Advocate approved the final draft. */
  approved: z.boolean(),
  /** Issues still open on the final draft (revision limit reached or nothing actionable). */
  unresolvedIssues: z.array(CritiqueIssueSchema),
  isDemoMode: z.boolean(),
  /** Changes applied with "Refine with AI", oldest first. Older saved plans have none. */
  refinements: z.array(RefinementRecordSchema).max(MAX_REFINEMENTS).default([]),
});
export type FinalPlan = z.infer<typeof FinalPlanSchema>;

export const REFINE_INSTRUCTION_MAX = 300;

/** POST /api/plan/refine body: the current plan and the change the user wants. */
export const RefineRequestSchema = z.object({
  plan: FinalPlanSchema,
  instruction: z
    .string()
    .trim()
    .min(3, "Describe the change in a few words.")
    .max(REFINE_INSTRUCTION_MAX, `Keep the change under ${REFINE_INSTRUCTION_MAX} characters.`),
});
export type RefineRequest = z.infer<typeof RefineRequestSchema>;

/**
 * Mastermind's routing of a change request: which sections must change and how, and
 * any new values for the brief itself.
 */
export const RefineRoutingSchema = z.object({
  summary: z.string().min(1).max(400),
  changes: z
    .array(
      z.object({
        area: CritiqueAreaSchema,
        instruction: z.string().min(1).max(300),
      })
    )
    .max(3),
  briefChanges: z
    .object({
      guests: z.number().int().min(1).max(10_000).nullish(),
      budget: z.number().min(100).max(1_000_000_000).nullish(),
      startTime: z.string().regex(TIME_24H_REGEX).nullish(),
      location: z.string().max(80).nullish(),
      requirements: z.string().max(300).nullish(),
    })
    // nullish, not optional: Groq's strict JSON mode (gpt-oss) makes every optional field
    // required and nullable, so unchanged values arrive as null.
    .nullish(),
});
export type RefineRouting = z.infer<typeof RefineRoutingSchema>;

export type AgentName = "mastermind" | "workhorse" | "devils_advocate";

export type StreamEvent =
  | {
      type: "agent_start";
      agent: AgentName;
      revision: number;
      status: string;
      areas?: CritiqueArea[];
    }
  | {
      type: "agent_done";
      agent: AgentName;
      revision: number;
      status: string;
      isDemoMode?: boolean;
    }
  | {
      type: "critique";
      revision: number;
      issues: CritiqueIssue[];
      approved: boolean;
      /** True when the flagged areas are being sent back to Workhorse for another revision. */
      sentBack: boolean;
      summary: string;
    }
  | {
      type: "revision";
      revision: number;
      fixedAreas: CritiqueArea[];
    }
  | {
      type: "complete";
      plan: FinalPlan;
      cached: boolean;
    }
  | {
      type: "error";
      message: string;
    };
