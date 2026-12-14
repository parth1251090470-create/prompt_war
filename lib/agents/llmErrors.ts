import { GoogleGenerativeAIAbortError, GoogleGenerativeAIFetchError } from "@google/generative-ai";
import { APIConnectionError, APIError } from "groq-sdk";

/**
 * Raised when a single LLM request exceeds its time window, or when the overall
 * live-LLM time budget is used up.
 */
export class LlmTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmTimeoutError";
  }
}

/** How a failed LLM call can be recovered: retry it, repair its output, or give up. */
export type LlmErrorKind = "retryable" | "malformed_output" | "fatal";

/** The HTTP status an SDK error carries, if any. */
export function getHttpStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

/**
 * Rate limit (429) or Groq's "request too large" for the model's per-minute token limit
 * (413): another model, with its own limit, can still take the request.
 */
export function isModelLimitError(err: unknown): boolean {
  const status = getHttpStatus(err);
  return status === 429 || status === 413;
}

/** Gemini reports its requested wait as a RetryInfo detail, e.g. { retryDelay: "9s" }. */
function getGeminiRetryDelayMs(err: GoogleGenerativeAIFetchError): number | undefined {
  for (const detail of err.errorDetails ?? []) {
    const record = detail as Record<string, unknown>;
    const type = record["@type"];
    const delay = record.retryDelay;
    if (typeof type === "string" && type.endsWith("RetryInfo") && typeof delay === "string") {
      const seconds = Number.parseFloat(delay);
      if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    }
  }
  return undefined;
}

/**
 * Reads the server's requested wait (Retry-After, in seconds or as an HTTP date) from a
 * Groq API error (or Gemini's RetryInfo detail), e.g. on HTTP 429 when the
 * tokens-per-minute limit is reached.
 */
export function getRetryAfterMs(err: unknown, now: number = Date.now()): number | undefined {
  if (err instanceof GoogleGenerativeAIFetchError) return getGeminiRetryDelayMs(err);
  if (!(err instanceof APIError) || !err.headers) return undefined;
  const value = err.headers.get("retry-after")?.trim();
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/**
 * Classifies an LLM failure by type and HTTP status rather than by message text.
 * - retryable: timeouts, connection failures, HTTP 429 and 5xx
 * - fatal: authentication / permission / unknown-model errors (4xx other than 400 and 429)
 * - malformed_output: everything else, e.g. invalid JSON, schema mismatch, or Groq's
 *   HTTP 400 "tool_use_failed"; worth one raw-text JSON-repair attempt
 */
export function classifyLlmError(err: unknown): LlmErrorKind {
  if (err instanceof LlmTimeoutError) return "retryable";
  // instanceof, not err.name: production builds minify class names and the SDK's
  // errors report name "Error". APIConnectionTimeoutError is a subclass.
  if (err instanceof APIConnectionError || err instanceof GoogleGenerativeAIAbortError) {
    return "retryable";
  }

  const status = getHttpStatus(err);
  if (status !== undefined) {
    if (status === 429 || status >= 500) return "retryable";
    if (status === 400) return "malformed_output";
    return "fatal";
  }
  return "malformed_output";
}
