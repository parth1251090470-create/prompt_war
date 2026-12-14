import { z } from "zod";
import { EVENT_INPUT_LIMITS, EventInputSchema, TIME_24H_REGEX } from "@/lib/schemas/eventInput";
import {
  BudgetOutputSchema,
  ChecklistItemSchema,
  CritiqueAreaSchema,
  CritiqueIssueSchema,
  ScheduleSlotSchema,
  TaskAssignmentSchema,
} from "@/lib/schemas/agentOutputs";

const L = EVENT_INPUT_LIMITS;

/** One send-back round: what was flagged and which sections Workhorse redid. */
export const RevisionRecordSchema = z.object({
  revision: z.number().int().nonnegative(),
  issues: z.array(CritiqueIssueSchema),
  fixedAreas: z.array(CritiqueAreaSchema),
  timestamp: z.string(),
});
/** One send-back round: what was flagged and which sections Workhorse redid. */
export type RevisionRecord = z.infer<typeof RevisionRecordSchema>;

/** How many applied changes a plan keeps in its history. */
export const MAX_REFINEMENTS = 20;

/** Longest change request "Refine with AI" accepts, in characters. */
export const REFINE_INSTRUCTION_MAX = 300;

/** One change the user asked for after the plan was made ("Refine with AI"). */
export const RefinementRecordSchema = z.object({
  instruction: z.string().min(1).max(REFINE_INSTRUCTION_MAX),
  summary: z.string().max(400),
  changedAreas: z.array(CritiqueAreaSchema),
  timestamp: z.string(),
});
/** One change the user asked for after the plan was made. */
export type RefinementRecord = z.infer<typeof RefinementRecordSchema>;

/** The finished plan the API streams back and the browser saves. */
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
/** The finished plan the API streams back and the browser saves. */
export type FinalPlan = z.infer<typeof FinalPlanSchema>;

/** POST /api/plan/refine body: the current plan and the change the user wants. */
export const RefineRequestSchema = z.object({
  plan: FinalPlanSchema,
  instruction: z
    .string()
    .trim()
    .min(3, "Describe the change in a few words.")
    .max(REFINE_INSTRUCTION_MAX, `Keep the change under ${REFINE_INSTRUCTION_MAX} characters.`),
});
/** POST /api/plan/refine body. */
export type RefineRequest = z.infer<typeof RefineRequestSchema>;

/**
 * Mastermind's routing of a change request: which sections must change and how, and
 * any new values for the brief itself (within the same limits as the brief form).
 */
export const RefineRoutingSchema = z.object({
  summary: z.string().min(1).max(400),
  changes: z
    .array(
      z.object({
        area: CritiqueAreaSchema,
        instruction: z.string().min(1).max(REFINE_INSTRUCTION_MAX),
      })
    )
    .max(3),
  briefChanges: z
    .object({
      guests: z.number().int().min(L.guestsMin).max(L.guestsMax).nullish(),
      budget: z.number().min(L.budgetMin).max(L.budgetMax).nullish(),
      startTime: z.string().regex(TIME_24H_REGEX).nullish(),
      location: z.string().max(L.locationMax).nullish(),
      requirements: z.string().max(L.requirementsMax).nullish(),
    })
    // nullish, not optional: Groq's strict JSON mode (gpt-oss) makes every optional field
    // required and nullable, so unchanged values arrive as null.
    .nullish(),
});
/** Mastermind's routing of a change request. */
export type RefineRouting = z.infer<typeof RefineRoutingSchema>;
