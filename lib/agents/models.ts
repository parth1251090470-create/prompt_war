/**
 * Which Groq model each agent call uses.
 *
 * Groq's free-tier limits (e.g. 8,000 tokens per minute) apply separately to each
 * model, so spreading the agents across models lets one plan use the sum of those
 * allowances instead of exhausting a single model's.
 */
export type AgentModelRole = "mastermind" | "schedule" | "budget" | "checklist" | "devils_advocate";

/** The model each agent role uses. */
export type AgentModels = Record<AgentModelRole, string>;

/** Every role that can be given its own model through GROQ_MODEL_<ROLE>. */
export const AGENT_MODEL_ROLES: readonly AgentModelRole[] = [
  "mastermind",
  "schedule",
  "budget",
  "checklist",
  "devils_advocate",
];

/**
 * Default split: the larger model plans and audits (2–3 calls per plan); the smaller
 * one drafts the three Workhorse sections in parallel. Both support reliable tool
 * calling on Groq, which structured output depends on.
 */
export const DEFAULT_AGENT_MODELS: Readonly<Record<AgentModelRole, string>> = {
  mastermind: "openai/gpt-oss-120b",
  schedule: "openai/gpt-oss-20b",
  budget: "openai/gpt-oss-20b",
  checklist: "openai/gpt-oss-20b",
  devils_advocate: "openai/gpt-oss-120b",
};

/** Environment variable that overrides the model for one agent role. */
export function agentModelEnvVar(role: AgentModelRole): string {
  return `GROQ_MODEL_${role.toUpperCase()}`;
}

/**
 * Resolves the model per agent role. Precedence:
 * 1. GROQ_MODEL_<ROLE> (e.g. GROQ_MODEL_BUDGET) for that role,
 * 2. GROQ_MODEL, which puts every agent on one model,
 * 3. DEFAULT_AGENT_MODELS.
 */
export function resolveAgentModels(
  env: Record<string, string | undefined> = process.env
): AgentModels {
  const shared = env.GROQ_MODEL?.trim();
  const resolved = {} as AgentModels;
  for (const role of AGENT_MODEL_ROLES) {
    resolved[role] = env[agentModelEnvVar(role)]?.trim() || shared || DEFAULT_AGENT_MODELS[role];
  }
  return resolved;
}

/** Prefix for models served by Google Gemini instead of Groq, e.g. "gemini:gemini-flash-lite-latest". */
export const GEMINI_PREFIX = "gemini:";

/** True for a model id with the "gemini:" prefix, which is sent to Google Gemini. */
export function isGeminiModel(model: string): boolean {
  return model.startsWith(GEMINI_PREFIX);
}

/** The provider's own model id, without the "gemini:" prefix. */
export function providerModelId(model: string): string {
  return isGeminiModel(model) ? model.slice(GEMINI_PREFIX.length) : model;
}

/**
 * Models a call may switch to when its own model is rate-limited (HTTP 429), in order.
 * Gemini is a separate provider with its own limits and is used only when
 * GEMINI_API_KEY is set. qwen is last: its tool calling is less reliable, but the
 * JSON-repair step covers it.
 */
export const DEFAULT_FALLBACK_MODELS: readonly string[] = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "gemini:gemini-flash-lite-latest",
  "qwen/qwen3.8-27b",
];

/**
 * Ordered models for one call: the role's model first, then the fallbacks (from
 * GROQ_FALLBACK_MODELS, comma-separated, or the defaults). Setting GROQ_FALLBACK_MODELS
 * to an empty value disables switching models. Gemini models are dropped when
 * GEMINI_API_KEY is not set.
 */
export function modelCandidates(
  primary: string,
  env: Record<string, string | undefined> = process.env
): [primary: string, ...fallbacks: string[]] {
  const configured = env.GROQ_FALLBACK_MODELS;
  const fallbacks =
    configured === undefined
      ? DEFAULT_FALLBACK_MODELS
      : configured
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean);
  const hasGemini = Boolean(env.GEMINI_API_KEY?.trim());
  return [primary, ...fallbacks.filter((m) => m !== primary && (hasGemini || !isGeminiModel(m)))];
}

/**
 * gpt-oss models are reasoning models: low effort keeps their hidden reasoning (and
 * token use) small, which matters under per-minute token limits. Other models get
 * the provider default.
 */
export function reasoningEffortFor(model: string): "low" | undefined {
  return model.startsWith("openai/gpt-oss") ? "low" : undefined;
}
