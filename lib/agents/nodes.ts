import {
  BudgetOutputSchema,
  ChecklistOutputSchema,
  type CritiqueArea,
  type CritiqueIssue,
  DevilsAdvocateOutputSchema,
  getDaysUntilEvent,
  MastermindOutputSchema,
  RefineRoutingSchema,
  type RevisionRecord,
  ScheduleOutputSchema,
  type StreamEvent,
  type TaskAssignment,
} from "@/lib/schemas/event";
import {
  buildBudgetPrompt,
  buildChecklistPrompt,
  buildDevilsAdvocatePrompt,
  buildMastermindPrompt,
  buildRefinePrompt,
  buildSchedulePrompt,
} from "@/lib/agents/prompts";
import type { StructuredInvoker } from "@/lib/agents/llm";
import type { AgentModelRole, AgentModels } from "@/lib/agents/models";
import {
  ALL_AREAS,
  type GraphStateType,
  type GraphUpdate,
  shouldSendBack,
} from "@/lib/agents/graphState";
import {
  applyBriefChanges,
  RefinementNotApplicableError,
  refinementIssues,
} from "@/lib/agents/refinement";
import { type RefineStart, type RunTracker, toFinalPlan } from "@/lib/agents/runTracker";
import {
  critiqueStatus,
  ensureUniqueChecklistIds,
  mergeCritiqueIssues,
} from "@/lib/agents/critique";
import { validateBudget } from "@/lib/validators/budget";
import { validateSchedule } from "@/lib/validators/schedule";
import { validateChecklist } from "@/lib/validators/checklist";

/**
 * Output token caps per agent, sized from measured usage with headroom. Groq reserves
 * the cap against the per-minute token limit, so generous caps waste free-tier quota.
 */
const MAX_OUTPUT_TOKENS: Record<AgentModelRole, number> = {
  mastermind: 1000,
  schedule: 1100,
  budget: 1000,
  checklist: 1500,
  devils_advocate: 1000,
};

/** Sampling temperature per call: low, so plans stay consistent and parseable. */
const TEMPERATURE = {
  mastermind: 0.3,
  refineRouting: 0.2,
  workhorse: 0.2,
  devilsAdvocate: 0.25,
} as const;

export { type RefineStart, RunTracker, toFinalPlan } from "@/lib/agents/runTracker";
export {
  critiqueStatus,
  ensureUniqueChecklistIds,
  mergeCritiqueIssues,
} from "@/lib/agents/critique";

/** Everything the agent nodes of one run share. */
export interface NodeContext {
  invoker: StructuredInvoker;
  models: AgentModels;
  isDemoMode: boolean;
  emit: (event: StreamEvent) => void;
  tracker: RunTracker;
  refine?: RefineStart;
}

function callOptions(ctx: NodeContext, role: AgentModelRole, temperature: number) {
  return { temperature, maxTokens: MAX_OUTPUT_TOKENS[role], model: ctx.models[role] };
}

/** Mastermind on a change request: decides which sections it affects. */
async function routeRefinement(
  ctx: NodeContext,
  refine: RefineStart,
  state: GraphStateType
): Promise<GraphUpdate> {
  ctx.emit({
    type: "agent_start",
    agent: "mastermind",
    revision: 0,
    status: "Reading your change request and deciding which sections it affects...",
  });
  const routing = await ctx.invoker.invokeStructured(
    RefineRoutingSchema,
    buildRefinePrompt(state.input, refine.plan, refine.instruction),
    callOptions(ctx, "mastermind", TEMPERATURE.refineRouting)
  );
  const nextInput = applyBriefChanges(state.input, routing.briefChanges);
  const issues = refinementIssues(routing, state.input, nextInput, refine.instruction);
  if (issues.length === 0) throw new RefinementNotApplicableError(routing.summary);

  const areas = Array.from(new Set(issues.map((issue) => issue.area)));
  ctx.tracker.refinement = {
    instruction: refine.instruction,
    summary: routing.summary,
    changedAreas: areas,
    timestamp: new Date().toISOString(),
  };
  ctx.emit({
    type: "agent_done",
    agent: "mastermind",
    revision: 0,
    status: `${routing.summary} Sending ${areas.join(", ")} to Workhorse.`,
    isDemoMode: ctx.isDemoMode,
  });

  // Mastermind's original assignments quote the old figures (budget, guests...), which
  // would contradict the updated brief; Workhorse then works from the brief alone.
  const briefChanged = JSON.stringify(nextInput) !== JSON.stringify(state.input);
  return {
    input: nextInput,
    issues,
    affectedAreas: areas,
    ...(briefChanged ? { tasks: [], mastermindSummary: routing.summary } : {}),
  };
}

/** Mastermind: splits the brief into one task per Workhorse section. */
export function createMastermindNode(ctx: NodeContext) {
  return async (state: GraphStateType): Promise<GraphUpdate> => {
    if (ctx.refine) return routeRefinement(ctx, ctx.refine, state);

    ctx.emit({
      type: "agent_start",
      agent: "mastermind",
      revision: state.revisions,
      status: "Decomposing event constraints into parallel workstreams...",
    });
    const result = await ctx.invoker.invokeStructured(
      MastermindOutputSchema,
      buildMastermindPrompt(state.input),
      callOptions(ctx, "mastermind", TEMPERATURE.mastermind)
    );
    ctx.emit({
      type: "agent_done",
      agent: "mastermind",
      revision: state.revisions,
      status: result.summary,
      isDemoMode: ctx.isDemoMode,
    });
    return {
      mastermindSummary: result.summary,
      tasks: result.tasks,
      affectedAreas: [...ALL_AREAS],
    };
  };
}

function workhorseStartStatus(ctx: NodeContext, revision: number, areas: CritiqueArea[]): string {
  if (ctx.refine && revision === 0) return `Applying your change to ${areas.join(", ")}...`;
  if (revision === 0) return "Drafting schedule, budget split, and checklist in parallel...";
  return `Revision ${revision}: fixing ${areas.join(", ")}...`;
}

/**
 * Workhorse: drafts (or fixes) only the affected sections, in parallel. Each section
 * sees its current draft and the issues raised against it.
 */
export function createWorkhorseNode(ctx: NodeContext) {
  return async (state: GraphStateType): Promise<GraphUpdate> => {
    const areas = state.affectedAreas.length > 0 ? state.affectedAreas : [...ALL_AREAS];
    ctx.emit({
      type: "agent_start",
      agent: "workhorse",
      revision: state.revisions,
      areas,
      status: workhorseStartStatus(ctx, state.revisions, areas),
    });

    const issuesFor = (area: CritiqueArea) => state.issues.filter((i) => i.area === area);
    const taskFor = (area: TaskAssignment["area"]) => state.tasks.find((t) => t.area === area);
    const options = (role: AgentModelRole) => callOptions(ctx, role, TEMPERATURE.workhorse);

    const [schedule, budget, checklist] = await Promise.all([
      areas.includes("schedule")
        ? ctx.invoker
            .invokeStructured(
              ScheduleOutputSchema,
              buildSchedulePrompt(
                state.input,
                taskFor("schedule"),
                issuesFor("schedule"),
                state.schedule.length > 0 ? state.schedule : undefined
              ),
              options("schedule")
            )
            .then((res) => res.slots)
        : state.schedule,
      areas.includes("budget")
        ? ctx.invoker.invokeStructured(
            BudgetOutputSchema,
            buildBudgetPrompt(
              state.input,
              taskFor("budget"),
              issuesFor("budget"),
              state.budget.items.length > 0 ? state.budget : undefined
            ),
            options("budget")
          )
        : state.budget,
      areas.includes("checklist")
        ? ctx.invoker
            .invokeStructured(
              ChecklistOutputSchema,
              buildChecklistPrompt(
                state.input,
                taskFor("checklist"),
                issuesFor("checklist"),
                state.checklist.length > 0 ? state.checklist : undefined
              ),
              options("checklist")
            )
            .then((res) => ensureUniqueChecklistIds(res.items))
        : state.checklist,
    ]);

    ctx.emit({
      type: "agent_done",
      agent: "workhorse",
      revision: state.revisions,
      status: `Completed ${areas.join(", ")}.`,
      isDemoMode: ctx.isDemoMode,
    });
    return { schedule, budget, checklist };
  };
}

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
