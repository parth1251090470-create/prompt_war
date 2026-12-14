/** What every agent node of one run shares, and the per-agent LLM call settings. */
import type { StreamEvent } from "@/lib/schemas/event";
import type { StructuredInvoker } from "@/lib/agents/llm";
import type { AgentModelRole, AgentModels } from "@/lib/agents/models";
import type { RefineStart, RunTracker } from "@/lib/agents/runTracker";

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
export const TEMPERATURE = {
  mastermind: 0.3,
  refineRouting: 0.2,
  workhorse: 0.2,
  devilsAdvocate: 0.25,
} as const;

/** Everything the agent nodes of one run share. */
export interface NodeContext {
  invoker: StructuredInvoker;
  models: AgentModels;
  isDemoMode: boolean;
  emit: (event: StreamEvent) => void;
  tracker: RunTracker;
  refine?: RefineStart;
}

/** Model, temperature and output cap for one agent call. */
export function callOptions(ctx: NodeContext, role: AgentModelRole, temperature: number) {
  return { temperature, maxTokens: MAX_OUTPUT_TOKENS[role], model: ctx.models[role] };
}
