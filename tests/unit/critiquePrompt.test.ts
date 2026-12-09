import { describe, expect, it } from "vitest";
import { buildDevilsAdvocatePrompt } from "@/lib/agents/prompts";
import { runAgentTrioGraph } from "@/lib/agents/graph";
import { createDemoInvoker } from "@/lib/agents/demo";
import type { StructuredInvoker } from "@/lib/agents/llm";
import { fixtureInput, fixtureIssue, makePlan } from "@/tests/fixtures/plan";
import { itemAt } from "@/tests/fixtures/itemAt";

describe("Devil's Advocate prompt", () => {
  const plan = makePlan();

  it("shows the critic every checklist task, one compact line each", () => {
    const { user } = buildDevilsAdvocatePrompt(
      fixtureInput,
      plan.schedule,
      plan.budget,
      plan.checklist,
      []
    );
    const payload = JSON.parse(user) as { checklist: string[]; previousIssues?: unknown };
    expect(payload.checklist).toHaveLength(plan.checklist.length);
    expect(payload.checklist[0]).toContain(itemAt(plan.checklist, 0).task);
    expect(payload.checklist[0]).toMatch(/^\[(essential|recommended)\/\w+\] .*due \d+ day/);
    expect(payload.previousIssues).toBeUndefined();
  });

  it("keeps fixed brief values out of scope and passes last round's issues", () => {
    const { system, user } = buildDevilsAdvocatePrompt(
      fixtureInput,
      plan.schedule,
      plan.budget,
      plan.checklist,
      [],
      [{ ...fixtureIssue, source: "devils_advocate", problem: "Dinner <b>too</b> short" }]
    );
    expect(system).toMatch(/fixed the total budget, the guest count/);
    const payload = JSON.parse(user) as { previousIssues: Array<{ problem: string }> };
    expect(payload.previousIssues[0]?.problem).toBe("Dinner btoo/b short");
  });
});

describe("revision rounds", () => {
  it("give the critic its own issues from the round that sent the work back", async () => {
    const demo = createDemoInvoker(fixtureInput);
    const critiques: Array<{ previousIssues?: Array<{ problem: string }> }> = [];
    let round = 0;
    const invoker: StructuredInvoker = {
      invokeStructured: async (schema, messages, options) => {
        if (!messages.system.startsWith("You are Devil's Advocate")) {
          return demo.invokeStructured(schema, messages, options);
        }
        critiques.push(JSON.parse(messages.user));
        round += 1;
        // First round: a critic-only issue sends the work back; then approve.
        return (
          round === 1
            ? {
                status: "revise",
                summary: "Dinner too short.",
                issues: [{ ...fixtureIssue, area: "schedule", problem: "Dinner too short" }],
              }
            : { status: "approved", summary: "Fixed.", issues: [] }
        ) as never;
      },
    };

    const result = await runAgentTrioGraph(fixtureInput, { invoker });
    expect(result.approved).toBe(true);
    expect(itemAt(critiques, 0).previousIssues).toBeUndefined();
    expect(critiques.at(-1)?.previousIssues?.map((i) => i.problem)).toContain("Dinner too short");
  });
});
