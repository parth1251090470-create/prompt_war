import { getDaysUntilEvent } from "@/lib/dates";
import {
  type CritiqueIssue,
  DevilsAdvocateOutputSchema,
  type RevisionRecord,
} from "@/lib/schemas/event";
import { buildDevilsAdvocatePrompt } from "@/lib/agents/prompts";
import { type GraphStateType, type GraphUpdate, shouldSendBack } from "@/lib/agents/graphState";
import { toFinalPlan } from "@/lib/agents/runTracker";
import { critiqueStatus, mergeCritiqueIssues } from "@/lib/agents/critique";
import { validateBudget } from "@/lib/validators/budget";
import { validateSchedule } from "@/lib/validators/schedule";
import { validateChecklist } from "@/lib/validators/checklist";
import { validateRequirements } from "@/lib/validators/requirements";
import { callOptions, TEMPERATURE, type NodeContext } from "@/lib/agents/nodeContext";

/**
 * The LLM critic's own issues from the round that sent this revision back, so it checks
 * them instead of starting from scratch (code guardrail issues are re-checked in code).
 */
function previousCriticIssues(state: GraphStateType): CritiqueIssue[] {
  const last = state.revisionHistory.at(-1);
  if (!last || last.revision !== state.revisions) return [];
  return last.issues.filter((issue) => issue.source === "devils_advocate");
}

/**
 * Devil's Advocate: runs the code guardrails, asks the LLM for a critique, and decides
 * whether to approve the plan or send the flagged sections back to Workhorse.
 */
export function createDevilsAdvocateNode(ctx: NodeContext) {
  return async (state: GraphStateType): Promise<GraphUpdate> => {
    ctx.emit({
      type: "agent_start",
      agent: "devils_advocate",
      revision: state.revisions,
      status: "Running deterministic guardrails & adversarial review...",
    });

    const { input } = state;
    const validatorIssues: CritiqueIssue[] = [
      ...validateSchedule(state.schedule),
      ...validateBudget(state.budget, input.budget, input.currency),
      ...validateChecklist(state.checklist, input.guests, getDaysUntilEvent(input.date)),
      ...validateRequirements(input.requirements, state.checklist, state.budget),
    ];
    const review = await ctx.invoker.invokeStructured(
      DevilsAdvocateOutputSchema,
      buildDevilsAdvocatePrompt(
        input,
        state.schedule,
        state.budget,
        state.checklist,
        validatorIssues,
        previousCriticIssues(state)
      ),
      callOptions(ctx, "devils_advocate", TEMPERATURE.devilsAdvocate)
    );

    const issues = mergeCritiqueIssues(validatorIssues, review.issues);
    const approved = issues.length === 0 && review.status === "approved";
    const affectedAreas = Array.from(new Set(issues.map((issue) => issue.area)));
    const sendBack = shouldSendBack(approved, issues.length, state.revisions);
    const nextRevision = sendBack ? state.revisions + 1 : state.revisions;

    ctx.emit({
      type: "critique",
      revision: state.revisions,
      issues,
      approved,
      sentBack: sendBack,
      summary: review.summary,
    });
    ctx.emit({
      type: "agent_done",
      agent: "devils_advocate",
      revision: state.revisions,
      status: critiqueStatus(approved, sendBack, issues, affectedAreas, nextRevision),
      isDemoMode: ctx.isDemoMode,
    });

    const revisionHistory: RevisionRecord[] = [...state.revisionHistory];
    if (sendBack) {
      revisionHistory.push({
        revision: nextRevision,
        issues,
        fixedAreas: affectedAreas,
        timestamp: new Date().toISOString(),
      });
      ctx.emit({ type: "revision", revision: nextRevision, fixedAreas: affectedAreas });
    }

    ctx.tracker.lastReviewed = toFinalPlan(state, ctx, {
      summary: review.summary,
      approved,
      issues,
    });

    return {
      issues,
      affectedAreas,
      revisions: nextRevision,
      revisionHistory,
      devilAdvocateSummary: review.summary,
      approved,
      sendBack,
    };
  };
}
