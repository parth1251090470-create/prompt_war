import "server-only";
import { ChatGroq } from "@langchain/groq";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import type { z } from "zod";
import {
  DEFAULT_AGENT_MODELS,
  isGeminiModel,
  modelCandidates,
  providerModelId,
  reasoningEffortFor,
} from "@/lib/agents/models";
import {
  classifyLlmError,
  getHttpStatus,
  getRetryAfterMs,
  isModelLimitError,
  LlmTimeoutError,
} from "@/lib/agents/llmErrors";
import { buildRepairSystemPrompt, repairAndParseJson } from "@/lib/agents/jsonRepair";
import { abortReason, runWithinWindow, sleep } from "@/lib/agents/abortable";

export {
  classifyLlmError,
  getRetryAfterMs,
  LlmTimeoutError,
  type LlmErrorKind,
} from "@/lib/agents/llmErrors";
import { logger } from "@/lib/logger";
export { buildRepairSystemPrompt, repairAndParseJson } from "@/lib/agents/jsonRepair";

/** Per-call settings for a structured LLM call. */
export interface InvokeOptions {
  temperature?: number;
  /** Output cap. Groq reserves it against the tokens-per-minute limit, so keep it tight. */
  maxTokens?: number;
  /** Model id for this call; see lib/agents/models.ts. */
  model?: string;
}

/** The system and user prompts of one call. */
export interface ChatMessages {
  system: string;
  user: string;
}

/** Calls an LLM and returns output validated against a Zod schema (live or Demo Mode). */
export interface StructuredInvoker {
  invokeStructured<T>(
    schema: z.ZodType<T>,
    messages: ChatMessages,
    options?: InvokeOptions
  ): Promise<T>;
}

/** Limits shared by every call of one planning run. */
export interface GroqInvokerOptions {
  /** Epoch ms after which no new LLM request is started. */
  deadline?: number;
  /** Aborts every in-flight and future request (e.g. the client disconnected). */
  signal?: AbortSignal;
}

const DEFAULT_MODEL = DEFAULT_AGENT_MODELS.mastermind;
const DEFAULT_TEMPERATURE = 0.2;
const DEFAULT_MAX_TOKENS = 1600;
const REQUEST_TIMEOUT_MS = 20_000;
const MIN_REQUEST_WINDOW_MS = 1_500;
const MAX_RETRIES = 2;
const BASE_BACKOFF_MS = 400;
const MAX_RETRY_AFTER_MS = 10_000;

/** Checks whether a server-side Groq API key is configured. */
export function hasGroqApiKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

type ChatModel = ChatGroq | ChatGoogleGenerativeAI;

/**
 * Builds the LangChain chat model for one model id. LangChain's own retry loop is off
 * (retries are handled here) so the time budget stays predictable.
 */
function createChatModel(model: string, options: InvokeOptions | undefined): ChatModel {
  const temperature = options?.temperature ?? DEFAULT_TEMPERATURE;
  const maxTokens = options?.maxTokens ?? DEFAULT_MAX_TOKENS;
  if (isGeminiModel(model)) {
    return new ChatGoogleGenerativeAI({
      temperature,
      maxOutputTokens: maxTokens,
      maxRetries: 0,
      apiKey: process.env.GEMINI_API_KEY?.trim(),
      model: providerModelId(model),
    });
  }
  return new ChatGroq({
    temperature,
    maxTokens,
    maxRetries: 0,
    apiKey: process.env.GROQ_API_KEY?.trim(),
    model,
    reasoningEffort: reasoningEffortFor(model),
  });
}

function toChat(messages: ChatMessages) {
  return [
    { role: "system", content: messages.system },
    { role: "user", content: messages.user },
  ];
}

/**
 * Wait before the next attempt: exponential backoff, but at least as long as the server
 * asked for (e.g. Groq's tokens-per-minute limit on HTTP 429), capped.
 */
function retryDelayMs(attempt: number, ...errors: unknown[]): number {
  const requested = errors.map((err) => getRetryAfterMs(err)).find((ms) => ms !== undefined);
  return Math.max(BASE_BACKOFF_MS * 2 ** attempt, Math.min(requested ?? 0, MAX_RETRY_AFTER_MS));
}

/** The model a call starts on: its own, else GROQ_MODEL, else the default. */
function primaryModel(options?: InvokeOptions): string {
  return options?.model?.trim() || process.env.GROQ_MODEL?.trim() || DEFAULT_MODEL;
}

/** Walks the model fallback chain of one call, logging each switch (model ids and status only). */
class ModelChain {
  current: string;
  /** True once the call has moved off its first model. */
  onFallback = false;
  private readonly remaining: string[];

  constructor(primary: string) {
    const [first, ...fallbacks] = modelCandidates(primary);
    this.current = first;
    this.remaining = fallbacks;
  }

  /** Moves on to the next model because of `reason`; false when none is left. */
  advance(reason: unknown): boolean {
    const next = this.remaining.shift();
    if (next === undefined) return false;
    logger.warn(
      "llm",
      `${this.current} failed (HTTP ${getHttpStatus(reason) ?? "n/a"}); switching to ${next}.`
    );
    this.current = next;
    this.onFallback = true;
    return true;
  }
}

/**
 * Creates a structured-output invoker (Groq, with Gemini as an optional fallback) with:
 * - a per-request time window that also respects an overall deadline,
 * - on HTTP 429 / 413, a switch to the next model in modelCandidates() (Groq limits are
 *   per model; Gemini, when configured, is a separate provider with its own limits),
 * - retries with backoff for transient failures only (timeouts, 429, 5xx), honouring
 *   the server's Retry-After when it asks for a longer wait,
 * - a raw-text JSON-repair call, given the exact JSON Schema, when the model returns
 *   malformed output (then retried like a transient failure),
 * - cancellation through the caller's AbortSignal.
 */
export function createGroqInvoker(invokerOptions: GroqInvokerOptions = {}): StructuredInvoker {
  const { deadline = Number.POSITIVE_INFINITY, signal } = invokerOptions;

  const nextWindowMs = (): number => {
    const remaining = deadline - Date.now();
    if (remaining < MIN_REQUEST_WINDOW_MS) {
      throw new LlmTimeoutError("Live LLM time budget exhausted.");
    }
    return Math.min(REQUEST_TIMEOUT_MS, remaining);
  };

  const throwIfAborted = () => {
    if (signal?.aborted) throw abortReason(signal);
  };

  /** One structured call; the result is validated against the schema. */
  const invokeOnce = async <T>(llm: ChatModel, schema: z.ZodType<T>, messages: ChatMessages) => {
    const structured = llm.withStructuredOutput(schema);
    const result = await runWithinWindow(
      (s) => structured.invoke(toChat(messages), { signal: s }),
      nextWindowMs(),
      signal
    );
    return schema.parse(result);
  };

  /** Asks for plain JSON text matching the schema and repairs it locally. */
  const repairOnce = async <T>(llm: ChatModel, schema: z.ZodType<T>, messages: ChatMessages) => {
    const repairMessages = {
      ...messages,
      system: buildRepairSystemPrompt(messages.system, schema),
    };
    const raw = await runWithinWindow(
      (s) => llm.invoke(toChat(repairMessages), { signal: s }),
      nextWindowMs(),
      signal
    );
    const text = typeof raw.content === "string" ? raw.content : JSON.stringify(raw.content);
    return repairAndParseJson(text, schema);
  };

  /** The repair call's result, or why it failed. */
  const tryRepair = async <T>(
    llm: ChatModel,
    schema: z.ZodType<T>,
    messages: ChatMessages
  ): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> => {
    try {
      return { ok: true, value: await repairOnce(llm, schema, messages) };
    } catch (error) {
      throwIfAborted();
      return { ok: false, error };
    }
  };

  /**
   * Waits before retry number `attempt`. Returns false, without waiting, when the retries
   * are used up or the wait would leave too little of the time budget.
   */
  const waitBeforeRetry = async (attempt: number, ...errors: unknown[]): Promise<boolean> => {
    if (attempt >= MAX_RETRIES) return false;
    const delayMs = retryDelayMs(attempt, ...errors);
    if (deadline - Date.now() - delayMs < MIN_REQUEST_WINDOW_MS) return false;
    await sleep(delayMs, signal);
    return true;
  };

  return {
    async invokeStructured<T>(
      schema: z.ZodType<T>,
      messages: ChatMessages,
      options?: InvokeOptions
    ): Promise<T> {
      const chain = new ModelChain(primaryModel(options));
      let retries = 0;
      let lastError: unknown;

      for (;;) {
        const llm = createChatModel(chain.current, options);
        let failure: unknown;
        try {
          return await invokeOnce(llm, schema, messages);
        } catch (err) {
          throwIfAborted();
          failure = err;
        }
        lastError = failure;
        const kind = classifyLlmError(failure);

        // Out of this model's quota: another model, with its own limit, can take it.
        if (isModelLimitError(failure) && chain.advance(failure)) continue;
        // A fatal error on a fallback (e.g. an invalid Gemini key or an unknown model id)
        // rules out only that model, not the call.
        if (kind === "fatal") {
          if (chain.onFallback && chain.advance(failure)) continue;
          break;
        }
        if (kind === "malformed_output") {
          const repaired = await tryRepair(llm, schema, messages);
          if (repaired.ok) return repaired.value;
          lastError = repaired.error;
          // The repair call can hit the rate limit too: move on rather than wait.
          if (getHttpStatus(repaired.error) === 429 && chain.advance(repaired.error)) continue;
        }

        // Malformed output is usually a one-off sampling miss, so it is retried like a
        // transient failure.
        if (!(await waitBeforeRetry(retries++, lastError, failure))) break;
      }

      throw lastError instanceof Error ? lastError : new Error("Groq invocation failed");
    },
  };
}
