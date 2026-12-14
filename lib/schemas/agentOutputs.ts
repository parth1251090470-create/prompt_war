import { z } from "zod";
import { TIME_24H_REGEX } from "@/lib/schemas/eventInput";

/** The work areas Mastermind assigns. */
export const TaskAreaSchema = z.enum(["venue_timing", "schedule", "budget", "checklist"]);
/** One work area Mastermind can assign. */
export type TaskArea = z.infer<typeof TaskAreaSchema>;

/** The plan sections Devil's Advocate can send back to Workhorse. */
export const CritiqueAreaSchema = z.enum(["schedule", "budget", "checklist"]);
/** One plan section that can be critiqued and revised. */
export type CritiqueArea = z.infer<typeof CritiqueAreaSchema>;

/** One bounded assignment from Mastermind. */
export const TaskAssignmentSchema = z.object({
  id: z.string().min(1),
  area: TaskAreaSchema,
  title: z.string().min(1).max(120),
  instructions: z.string().min(1).max(600),
  constraints: z.string().min(1).max(300),
});
/** One bounded assignment from Mastermind. */
export type TaskAssignment = z.infer<typeof TaskAssignmentSchema>;

/** Mastermind's breakdown of the brief. */
export const MastermindOutputSchema = z.object({
  summary: z.string().min(1).max(500),
  tasks: z.array(TaskAssignmentSchema).min(3).max(6),
});
/** Mastermind's breakdown of the brief. */
export type MastermindOutput = z.infer<typeof MastermindOutputSchema>;

/** One slot in the run of show. */
export const ScheduleSlotSchema = z.object({
  startTime: z.string().regex(TIME_24H_REGEX, "Start time must be HH:MM (24h)."),
  endTime: z.string().regex(TIME_24H_REGEX, "End time must be HH:MM (24h)."),
  title: z.string().min(1).max(120),
  owner: z.string().min(1).max(80),
  notes: z.string().min(1).max(300),
});
/** One slot in the run of show. */
export type ScheduleSlot = z.infer<typeof ScheduleSlotSchema>;

/** Workhorse's schedule draft. */
export const ScheduleOutputSchema = z.object({
  slots: z.array(ScheduleSlotSchema).min(2).max(20),
});
/** Workhorse's schedule draft. */
export type ScheduleOutput = z.infer<typeof ScheduleOutputSchema>;

/** One category of the budget split. */
export const BudgetLineSchema = z.object({
  category: z.string().min(1).max(80),
  amount: z.number().nonnegative(),
  percentage: z.number().min(0).max(100),
  rationale: z.string().min(1).max(240),
});
/** One category of the budget split. */
export type BudgetLine = z.infer<typeof BudgetLineSchema>;

/** Workhorse's budget draft. */
export const BudgetOutputSchema = z.object({
  items: z.array(BudgetLineSchema).min(2).max(15),
  contingencyNote: z.string().min(1).max(300),
});
/** Workhorse's budget draft. */
export type BudgetOutput = z.infer<typeof BudgetOutputSchema>;

/** The kinds of checklist task, used to verify the essentials are covered. */
export const ChecklistCategorySchema = z.enum([
  "food",
  "seating",
  "venue",
  "logistics",
  "safety",
  "av_tech",
  "guest_exp",
]);
/** One kind of checklist task. */
export type ChecklistCategory = z.infer<typeof ChecklistCategorySchema>;

/** One task on the operations checklist. */
export const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  category: ChecklistCategorySchema,
  task: z.string().min(1).max(200),
  quantityHint: z.string().min(1).max(100),
  /** Whole days before the event date by which the task must be done (0 = event day). */
  dueDaysBefore: z.number().int().min(0).max(365),
  priority: z.enum(["essential", "recommended"]),
});
/** One task on the operations checklist. */
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

/** Workhorse's checklist draft. */
export const ChecklistOutputSchema = z.object({
  items: z.array(ChecklistItemSchema).min(4).max(30),
});
/** Workhorse's checklist draft. */
export type ChecklistOutput = z.infer<typeof ChecklistOutputSchema>;

/** One problem found in a draft, with the fix Workhorse should make. */
export const CritiqueIssueSchema = z.object({
  severity: z.enum(["high", "medium", "low"]),
  area: CritiqueAreaSchema,
  problem: z.string().min(1).max(300),
  fix_instruction: z.string().min(1).max(300),
  /** validator = code guardrail, devils_advocate = LLM critic, user = a requested change. */
  source: z.enum(["validator", "devils_advocate", "user"]).default("devils_advocate"),
});
/** One problem found in a draft, with the fix Workhorse should make. */
export type CritiqueIssue = z.infer<typeof CritiqueIssueSchema>;

/** Devil's Advocate's verdict on a draft. */
export const DevilsAdvocateOutputSchema = z.object({
  status: z.enum(["approved", "revise"]),
  summary: z.string().min(1).max(400),
  // No source field: the graph sets it. A defaulted field would become required and
  // nullable in strict JSON mode, and null fails the default.
  issues: z.array(CritiqueIssueSchema.omit({ source: true })),
});
/** Devil's Advocate's verdict on a draft. */
export type DevilsAdvocateOutput = z.infer<typeof DevilsAdvocateOutputSchema>;
