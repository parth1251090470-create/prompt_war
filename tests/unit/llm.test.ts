import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { APIConnectionError, APIError } from "groq-sdk";
import { GoogleGenerativeAIFetchError } from "@google/generative-ai";
import { MastermindOutputSchema } from "@/lib/schemas/event";
import {
  buildRepairSystemPrompt,
  classifyLlmError,
  createGroqInvoker,
  getRetryAfterMs,
  LlmTimeoutError,
} from "@/lib/agents/llm";

const httpError = (status: number, headers: Record<string, string> = {}) =>
  APIError.generate(status, { error: { message: "x" } }, undefined, new Headers(headers));

describe("classifyLlmError", () => {
  it("retries timeouts, connection failures, 429 and 5xx", () => {
    expect(classifyLlmError(new LlmTimeoutError("LLM request timed out after 20000ms"))).toBe(
      "retryable"
    );
    expect(classifyLlmError(new APIConnectionError({ message: "Connection error." }))).toBe(
      "retryable"
    );
    expect(classifyLlmError(httpError(429))).toBe("retryable");
    expect(classifyLlmError(httpError(503))).toBe("retryable");
  });

  it("does not retry auth or permission failures", () => {
    expect(classifyLlmError(httpError(401))).toBe("fatal");
    expect(classifyLlmError(httpError(403))).toBe("fatal");
  });

  it("treats parse/schema failures and HTTP 400 as malformed output, not by message text", () => {
    expect(classifyLlmError(new SyntaxError("Unexpected token"))).toBe("malformed_output");
    expect(classifyLlmError(httpError(400))).toBe("malformed_output");
    // Message text containing "500" or "timeout" must not change the classification
    expect(classifyLlmError(new Error("expected 1500 tokens, timeout field missing"))).toBe(
      "malformed_output"
    );
  });
});

describe("Gemini errors", () => {
  const geminiError = (status: number, retryDelay?: string) =>
    new GoogleGenerativeAIFetchError(
      "[GoogleGenerativeAI Error]",
      status,
      "x",
      retryDelay
        ? [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay } as never]
        : []
    );

  it("classifies by HTTP status and reads the RetryInfo delay", () => {
    expect(classifyLlmError(geminiError(429))).toBe("retryable");
    expect(classifyLlmError(geminiError(403))).toBe("fatal");
    expect(getRetryAfterMs(geminiError(429, "9s"))).toBe(9000);
    expect(getRetryAfterMs(geminiError(429))).toBeUndefined();
  });
});

describe("buildRepairSystemPrompt", () => {
  it("gives the model the exact JSON Schema, including required fields", () => {
    const prompt = buildRepairSystemPrompt("You are Mastermind.", MastermindOutputSchema);
    expect(prompt.startsWith("You are Mastermind.")).toBe(true);
    const schemaJson = JSON.parse(prompt.slice(prompt.indexOf("{"))) as {
      required: string[];
      properties: Record<string, unknown>;
    };
    expect(schemaJson.required).toEqual(expect.arrayContaining(["summary", "tasks"]));
    expect(Object.keys(schemaJson.properties)).toEqual(["summary", "tasks"]);
  });
});

describe("getRetryAfterMs", () => {
  it("reads Retry-After seconds from a 429 response", () => {
    expect(getRetryAfterMs(httpError(429, { "retry-after": "1" }))).toBe(1000);
    expect(getRetryAfterMs(httpError(429, { "retry-after": "0.75" }))).toBe(750);
  });

  it("reads Retry-After as an HTTP date", () => {
    const now = Date.parse("2026-12-09T04:00:00Z");
    const err = httpError(503, { "retry-after": "Wed, 09 Dec 2026 04:00:03 GMT" });
    expect(getRetryAfterMs(err, now)).toBe(3000);
  });

  it("returns undefined without the header or for non-API errors", () => {
    expect(getRetryAfterMs(httpError(429))).toBeUndefined();
    expect(getRetryAfterMs(new Error("boom"))).toBeUndefined();
  });
});

describe("createGroqInvoker", () => {
  // A placeholder key is enough: these cases must fail before any network request.
  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "test-placeholder-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses to start a request once the time budget is used up", async () => {
    const invoker = createGroqInvoker({ deadline: Date.now() - 1 });
    await expect(
      invoker.invokeStructured(z.object({ ok: z.boolean() }), { system: "s", user: "u" })
    ).rejects.toBeInstanceOf(LlmTimeoutError);
  });

  it("rejects immediately when the caller has already aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("Client disconnected."));
    const invoker = createGroqInvoker({ signal: controller.signal });
    await expect(
      invoker.invokeStructured(z.object({ ok: z.boolean() }), { system: "s", user: "u" })
    ).rejects.toThrow("Client disconnected.");
  });
});
