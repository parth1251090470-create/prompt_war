import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StreamEvent } from "@/lib/schemas/event";
import { fixtureInput } from "@/tests/fixtures/plan";
import type * as LlmModule from "@/lib/agents/llm";

// The live LLM fails every call, as when the provider is down.
vi.mock("@/lib/agents/llm", async (importOriginal) => {
  const actual = await importOriginal<typeof LlmModule>();
  return {
    ...actual,
    createGroqInvoker: () => ({
      invokeStructured: async () => {
        throw new Error("Service unavailable");
      },
    }),
  };
});

const { runAgentTrioGraph, runRefinement } = await import("@/lib/agents/graph");

describe("live LLM failure", () => {
  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("finishes a new plan in Demo Mode and says so", async () => {
    const events: StreamEvent[] = [];
    const plan = await runAgentTrioGraph(fixtureInput, { emit: (e) => events.push(e) });
    expect(plan.isDemoMode).toBe(true);
    expect(plan.schedule.length).toBeGreaterThan(0);
    expect(events).toContainEqual(
      expect.objectContaining({ status: "Live LLM unavailable; switching to Demo Mode." })
    );
  });

  it("does not replace a plan with Demo Mode when a refinement fails", async () => {
    const plan = await runAgentTrioGraph(fixtureInput);
    await expect(runRefinement(plan, "Add 20 guests")).rejects.toThrow("Service unavailable");
  });

  it("does not fall back when the client has gone away", async () => {
    const controller = new AbortController();
    controller.abort(new Error("Client disconnected"));
    await expect(runAgentTrioGraph(fixtureInput, { signal: controller.signal })).rejects.toThrow();
  });
});
