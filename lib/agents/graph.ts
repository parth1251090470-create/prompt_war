import { END, START, StateGraph } from "@langchain/langgraph";
import type { EventInput, FinalPlan, StreamEvent } from "@/lib/schemas/event";
import { createGroqInvoker, hasGroqApiKey, type StructuredInvoker } from "@/lib/agents/llm";
import { createDemoInvoker } from "@/lib/agents/demo";
import { resolveAgentModels } from "@/lib/agents/models";
import { AgentGraphState, initialGraphState, routeAfterCritique } from "@/lib/agents/graphState";
import {
  createDevilsAdvocateNode,
  createMastermindNode,
  createWorkhorseNode,
  type NodeContext,
  type RefineStart,
  RunTracker,
  toFinalPlan,
} from "@/lib/agents/nodes";

export {
  MAX_REVISIONS,
  routeAfterCritique,
  shouldSendBack,
  type GraphStateType,
} from "@/lib/agents/graphState";
export { ensureUniqueChecklistIds } from "@/lib/agents/nodes";
export {
  applyBriefChanges,
  RefinementNotApplicableError,
  refinementIssues,
} from "@/lib/agents/refinement";
import { logger } from "@/lib/logger";

/**
 * Time budget for all live LLM calls of one plan. It leaves headroom under the
 * route's 60 s maxDuration so the Demo Mode fallback can still finish.
 */
export const LIVE_LLM_BUDGET_MS = 40_000;

/** Options for one planning run. */
export interface RunPlanOptions {
  emit?: (event: StreamEvent) => void;
  invoker?: StructuredInvoker;
  forceDemo?: boolean;
  /** Cancels the run, e.g. when the client disconnects. */
  signal?: AbortSignal;
}

const noop = () => {};

function shouldUseDemoMode(options: RunPlanOptions): boolean {
  return Boolean(options.forceDemo || (!options.invoker && !hasGroqApiKey()));
}

function createLiveInvoker(signal?: AbortSignal): StructuredInvoker {
  return createGroqInvoker({ deadline: Date.now() + LIVE_LLM_BUDGET_MS, signal });
}

/**
 * Executes The Agent Trio LangGraph state machine:
 * Mastermind -> Workhorse (parallel) -> Deterministic Validators + Devil's Advocate -> Conditional Send-Back.
 * If the live LLM fails, the plan is completed in Demo Mode instead.
 */
export async function runAgentTrioGraph(
  input: EventInput,
  options: RunPlanOptions = {}
): Promise<FinalPlan> {
  const emit = options.emit ?? noop;
  const { signal } = options;

  if (shouldUseDemoMode(options)) {
    return executeGraph(input, createDemoInvoker(input), true, emit, signal);
  }

  try {
    return await executeGraph(
      input,
      options.invoker ?? createLiveInvoker(signal),
      false,
      emit,
      signal
    );
  } catch (err) {
    if (signal?.aborted || options.invoker) throw err;
    logger.error("agent-trio", "Live LLM failed; falling back to Demo Mode.", err);
    emit({
      type: "agent_done",
      agent: "mastermind",
      revision: 0,
      status: "Live LLM unavailable; switching to Demo Mode.",
      isDemoMode: true,
    });
    return executeGraph(input, createDemoInvoker(input), true, emit, signal);
  }
}

/**
 * "Refine with AI": applies a change request to a finished plan. Mastermind routes the
 * request, Workhorse edits only the affected sections (seeing their current draft), and
 * Devil's Advocate reviews the result with the usual send-back loop.
 *
 * Unlike a new plan, a failed live refinement is not replaced by a Demo Mode plan: the
 * caller keeps the user's current plan and reports the error.
 */
export async function runRefinement(
  plan: FinalPlan,
  instruction: string,
  options: RunPlanOptions = {}
): Promise<FinalPlan> {
  const { signal } = options;
  const isDemoMode = shouldUseDemoMode(options);
  const invoker =
    options.invoker ?? (isDemoMode ? createDemoInvoker(plan.input) : createLiveInvoker(signal));
  return executeGraph(plan.input, invoker, isDemoMode, options.emit ?? noop, signal, {
    plan,
    instruction,
  });
}

function buildWorkflow(ctx: NodeContext) {
  return new StateGraph(AgentGraphState)
    .addNode("mastermind", createMastermindNode(ctx))
    .addNode("workhorse", createWorkhorseNode(ctx))
    .addNode("devils_advocate", createDevilsAdvocateNode(ctx))
    .addEdge(START, "mastermind")
    .addEdge("mastermind", "workhorse")
    .addEdge("workhorse", "devils_advocate")
    .addConditionalEdges("devils_advocate", routeAfterCritique, {
      workhorse: "workhorse",
      [END]: END,
    })
    .compile();
}

async function executeGraph(
  input: EventInput,
  invoker: StructuredInvoker,
  isDemoMode: boolean,
  emit: (event: StreamEvent) => void,
  signal?: AbortSignal,
  refine?: RefineStart
): Promise<FinalPlan> {
  const tracker = new RunTracker(refine?.plan.refinements);
  const ctx: NodeContext = {
    invoker,
    models: resolveAgentModels(),
    isDemoMode,
    emit,
    tracker,
    refine,
  };

  try {
    const finalState = await buildWorkflow(ctx).invoke(initialGraphState(input, refine?.plan), {
      signal,
    });
    return toFinalPlan(finalState, ctx, {
      summary: finalState.devilAdvocateSummary,
      approved: finalState.approved,
      issues: finalState.issues,
    });
  } catch (err) {
    // A later revision round failed (e.g. the live time budget ran out): return the last
    // plan Devil's Advocate fully reviewed instead of discarding the live work.
    const reviewed = tracker.lastReviewed;
    if (signal?.aborted || !reviewed) throw err;
    logger.warn(
      "agent-trio",
      "Revision round failed; returning the last reviewed draft for human review.",
      err
    );
    emit({
      type: "agent_done",
      agent: "workhorse",
      revision: reviewed.revisions.length + 1,
      status:
        "The revision could not finish (the AI service hit its time or rate limit); returning the last reviewed draft for human review.",
      isDemoMode,
    });
    return { ...reviewed, approved: false };
  }
}
