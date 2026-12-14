import { Annotation, END } from "@langchain/langgraph";
import type {
  BudgetOutput,
  ChecklistItem,
  CritiqueArea,
  CritiqueIssue,
  EventInput,
  FinalPlan,
  RevisionRecord,
  ScheduleSlot,
  TaskAssignment,
} from "@/lib/schemas/event";

/** The three Workhorse sections, in display order. */
export const ALL_AREAS: readonly CritiqueArea[] = ["schedule", "budget", "checklist"];

/** Maximum number of send-back revisions Workhorse runs after the first draft. */
export const MAX_REVISIONS = 2;

/** Shared state that flows through the Mastermind → Workhorse → Devil's Advocate graph. */
export const AgentGraphState = Annotation.Root({
  input: Annotation<EventInput>,
  mastermindSummary: Annotation<string>,
  tasks: Annotation<TaskAssignment[]>,
  schedule: Annotation<ScheduleSlot[]>,
  budget: Annotation<BudgetOutput>,
  checklist: Annotation<ChecklistItem[]>,
  issues: Annotation<CritiqueIssue[]>,
  affectedAreas: Annotation<CritiqueArea[]>,
  revisions: Annotation<number>,
  revisionHistory: Annotation<RevisionRecord[]>,
  devilAdvocateSummary: Annotation<string>,
  approved: Annotation<boolean>,
  sendBack: Annotation<boolean>,
});

/** The full state the graph nodes read. */
export type GraphStateType = typeof AgentGraphState.State;
/** A partial state a graph node returns. */
export type GraphUpdate = typeof AgentGraphState.Update;

/**
 * Conditional edge: routes back to Workhorse only when Devil's Advocate decided on a
 * send-back (issues found and the revision limit not yet reached).
 */
export function routeAfterCritique(
  state: Pick<GraphStateType, "sendBack">
): "workhorse" | typeof END {
  return state.sendBack ? "workhorse" : END;
}

/** Decides whether a critique leads to another Workhorse revision. */
export function shouldSendBack(
  approved: boolean,
  issueCount: number,
  completedRevisions: number
): boolean {
  return !approved && issueCount > 0 && completedRevisions < MAX_REVISIONS;
}

/**
 * The graph's starting state. A refinement starts from the finished plan's sections so
 * Workhorse edits them instead of drafting from scratch.
 */
export function initialGraphState(input: EventInput, basePlan?: FinalPlan): GraphStateType {
  return {
    input,
    mastermindSummary: basePlan?.mastermindSummary ?? "",
    tasks: basePlan?.tasks ?? [],
    schedule: basePlan?.schedule ?? [],
    budget: basePlan?.budget ?? { items: [], contingencyNote: "" },
    checklist: basePlan?.checklist ?? [],
    issues: [],
    affectedAreas: [...ALL_AREAS],
    revisions: 0,
    revisionHistory: [],
    devilAdvocateSummary: "",
    approved: false,
    sendBack: false,
  };
}
