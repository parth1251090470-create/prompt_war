import type { CritiqueIssue, FinalPlan, RefinementRecord } from "@/lib/schemas/event";
import { MAX_REFINEMENTS } from "@/lib/schemas/event";
import type { GraphStateType } from "@/lib/agents/graphState";

/** A change request applied to a finished plan ("Refine with AI"). */
export interface RefineStart {
  plan: FinalPlan;
  instruction: string;
}

/**
 * Records what one graph run produced outside the graph state: the refinement applied
 * and the last plan Devil's Advocate fully reviewed (returned if a later round fails).
 */
export class RunTracker {
  refinement: RefinementRecord | null = null;
  lastReviewed: FinalPlan | null = null;

  constructor(private readonly previous: RefinementRecord[] = []) {}

  /** All refinements of the plan, newest last; FinalPlanSchema keeps at most MAX_REFINEMENTS. */
  refinements(): RefinementRecord[] {
    const all = this.refinement ? [...this.previous, this.refinement] : this.previous;
    return all.slice(-MAX_REFINEMENTS);
  }
}

/** Builds the plan a run returns from the graph state it ended with. */
export function toFinalPlan(
  state: GraphStateType,
  ctx: { isDemoMode: boolean; tracker: RunTracker },
  review: { summary: string; approved: boolean; issues: CritiqueIssue[] }
): FinalPlan {
  return {
    input: state.input,
    mastermindSummary: state.mastermindSummary,
    tasks: state.tasks,
    schedule: state.schedule,
    budget: state.budget,
    checklist: state.checklist,
    revisions: state.revisionHistory,
    devilAdvocateSummary: review.summary,
    approved: review.approved,
    unresolvedIssues: review.approved ? [] : review.issues,
    isDemoMode: ctx.isDemoMode,
    refinements: ctx.tracker.refinements(),
  };
}
