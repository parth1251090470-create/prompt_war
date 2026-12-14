import { MastermindOutputSchema, RefineRoutingSchema } from "@/lib/schemas/event";
import { buildMastermindPrompt, buildRefinePrompt } from "@/lib/agents/prompts";
import { ALL_AREAS, type GraphStateType, type GraphUpdate } from "@/lib/agents/graphState";
import {
  applyBriefChanges,
  RefinementNotApplicableError,
  refinementIssues,
} from "@/lib/agents/refinement";
import type { RefineStart } from "@/lib/agents/runTracker";
import { callOptions, TEMPERATURE, type NodeContext } from "@/lib/agents/nodeContext";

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
