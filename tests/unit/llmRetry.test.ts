import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { APIError } from "groq-sdk";
import { itemAt } from "@/tests/fixtures/itemAt";

// Scripted responses for the mocked ChatGroq: structured calls and raw-text calls.
const script = vi.hoisted(() => ({
  structured: [] as Array<() => unknown>,
  raw: [] as Array<() => unknown>,
  rawSystemPrompts: [] as string[],
  models: [] as string[],
}));

vi.mock("@langchain/groq", () => ({
  ChatGroq: class {
    constructor(fields: { model: string }) {
      script.models.push(fields.model);
    }
    withStructuredOutput() {
      return {
        invoke: async () => {
          const next = script.structured.shift();
          if (!next) throw new Error("No scripted structured response left");
          return next();
        },
      };
    }
    async invoke(messages: Array<{ role: string; content: string }>) {
      script.rawSystemPrompts.push(itemAt(messages, 0).content);
      const next = script.raw.shift();
      if (!next) throw new Error("No scripted raw response left");
      return { content: next() };
    }
  },
}));

vi.mock("@langchain/google-genai", () => ({
  ChatGoogleGenerativeAI: class {
    constructor(fields: { model: string }) {
      script.models.push(`gemini:${fields.model}`);
    }
    withStructuredOutput() {
      return {
        invoke: async () => {
          const next = script.structured.shift();
          if (!next) throw new Error("No scripted structured response left");
          return next();
        },
      };
    }
  },
}));

const { createGroqInvoker } = await import("@/lib/agents/llm");

const Schema = z.object({ summary: z.string(), count: z.number() });
const messages = { system: "You are Mastermind.", user: "Plan it." };
const rateLimited = (retryAfter: string) => () => {
  throw APIError.generate(
    429,
    { error: { message: "TPM limit" } },
    undefined,
    new Headers({ "retry-after": retryAfter })
  );
};

describe("createGroqInvoker retry loop", () => {
  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "test-placeholder-key");
    script.structured = [];
    script.raw = [];
    script.rawSystemPrompts = [];
    script.models = [];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("switches to the next model on HTTP 429 without waiting", async () => {
    script.structured = [rateLimited("9"), () => ({ summary: "ok", count: 1 })];

    const result = await createGroqInvoker().invokeStructured(Schema, messages, {
      model: "openai/gpt-oss-20b",
    });
    expect(result).toEqual({ summary: "ok", count: 1 });
    expect(script.models).toEqual(["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
  });

  it("moves to Gemini when every Groq model is rate-limited and a Gemini key is set", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-placeholder-key");
    vi.stubEnv("GROQ_FALLBACK_MODELS", "openai/gpt-oss-120b,gemini:gemini-flash-lite-latest");
    script.structured = [
      rateLimited("9"),
      rateLimited("9"),
      () => ({ summary: "from gemini", count: 2 }),
    ];

    const result = await createGroqInvoker().invokeStructured(Schema, messages, {
      model: "openai/gpt-oss-20b",
    });
    expect(result).toEqual({ summary: "from gemini", count: 2 });
    expect(script.models).toEqual([
      "openai/gpt-oss-20b",
      "openai/gpt-oss-120b",
      "gemini:gemini-flash-lite-latest",
    ]);
  });

  it("skips a fallback that fails with an account error and tries the next one", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-placeholder-key");
    vi.stubEnv("GROQ_FALLBACK_MODELS", "gemini:gemini-flash-lite-latest,qwen/qwen3.8-27b");
    script.structured = [
      rateLimited("9"),
      () => {
        throw APIError.generate(402, { error: { message: "no plan" } }, undefined, new Headers());
      },
      () => ({ summary: "from qwen", count: 4 }),
    ];

    const result = await createGroqInvoker().invokeStructured(Schema, messages, {
      model: "openai/gpt-oss-20b",
    });
    expect(result).toEqual({ summary: "from qwen", count: 4 });
    expect(script.models).toEqual([
      "openai/gpt-oss-20b",
      "gemini:gemini-flash-lite-latest",
      "qwen/qwen3.8-27b",
    ]);
  });

  it("switches model when a request is too large for this model's per-minute limit (413)", async () => {
    script.structured = [
      () => {
        throw APIError.generate(
          413,
          { error: { message: "Request too large" } },
          undefined,
          new Headers()
        );
      },
      () => ({ summary: "ok", count: 1 }),
    ];
    const result = await createGroqInvoker().invokeStructured(Schema, messages, {
      model: "openai/gpt-oss-20b",
    });
    expect(result).toEqual({ summary: "ok", count: 1 });
    expect(script.models).toEqual(["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
  });

  it("switches model when the JSON-repair call is rate-limited", async () => {
    script.structured = [() => ({ count: 1 }), () => ({ summary: "next model", count: 5 })];
    script.raw = [rateLimited("10")];

    const result = await createGroqInvoker().invokeStructured(Schema, messages, {
      model: "openai/gpt-oss-20b",
    });
    expect(result).toEqual({ summary: "next model", count: 5 });
    expect(script.models).toEqual(["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
  });

  it("waits for Retry-After on HTTP 429 when no other model is left, then succeeds", async () => {
    vi.stubEnv("GROQ_FALLBACK_MODELS", "");
    vi.useFakeTimers();
    script.structured = [rateLimited("1"), () => ({ summary: "ok", count: 1 })];

    const pending = createGroqInvoker().invokeStructured(Schema, messages);
    await vi.advanceTimersByTimeAsync(999);
    expect(script.structured).toHaveLength(1); // still waiting: backoff honours the 1 s
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ summary: "ok", count: 1 });
  });

  it("repairs malformed output with a schema-aware raw-text call", async () => {
    script.structured = [() => ({ count: 1 })]; // missing "summary"
    script.raw = [() => '```json\n{"summary":"fixed","count":2,}\n```'];

    await expect(createGroqInvoker().invokeStructured(Schema, messages)).resolves.toEqual({
      summary: "fixed",
      count: 2,
    });
    expect(script.rawSystemPrompts[0]).toContain('"summary"');
  });

  it("retries the structured call when the repair also fails", async () => {
    script.structured = [() => ({ count: 1 }), () => ({ summary: "second try", count: 3 })];
    script.raw = [() => "not json"];

    await expect(createGroqInvoker().invokeStructured(Schema, messages)).resolves.toEqual({
      summary: "second try",
      count: 3,
    });
  });

  it("does not retry authentication failures", async () => {
    script.structured = [
      () => {
        throw APIError.generate(401, { error: { message: "bad key" } }, undefined, new Headers());
      },
      () => ({ summary: "should not be reached", count: 0 }),
    ];

    await expect(createGroqInvoker().invokeStructured(Schema, messages)).rejects.toMatchObject({
      status: 401,
    });
    expect(script.structured).toHaveLength(1);
  });
});
