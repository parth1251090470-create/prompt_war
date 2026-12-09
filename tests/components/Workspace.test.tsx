// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlannerWorkspace from "@/components/PlannerWorkspace";
import AgentTrioStage from "@/components/AgentTrioStage";
import PlanOverview from "@/components/PlanOverview";
import ExportToolbar from "@/components/ExportToolbar";
import { INITIAL_AGENTS } from "@/lib/client/agentRun";
import { getPlanId, saveLastPlan } from "@/lib/planStorage";
import type { FinalPlan, StreamEvent } from "@/lib/schemas/event";
import { fixtureIssue, makePlan } from "@/tests/fixtures/plan";

/** A fetch Response that streams the given events as Server-Sent Events. */
function sseResponse(events: StreamEvent[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function runEvents(plan: FinalPlan): StreamEvent[] {
  return [
    { type: "agent_start", agent: "mastermind", revision: 0, status: "Splitting the brief" },
    { type: "agent_done", agent: "mastermind", revision: 0, status: "4 tasks", isDemoMode: true },
    { type: "agent_start", agent: "workhorse", revision: 0, status: "Drafting" },
    { type: "agent_done", agent: "workhorse", revision: 0, status: "Drafted", isDemoMode: true },
    {
      type: "critique",
      revision: 0,
      issues: [],
      approved: true,
      sentBack: false,
      summary: "All good",
    },
    { type: "complete", plan, cached: false },
  ];
}

describe("PlannerWorkspace", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("streams a plan from the agents and shows every section", async () => {
    const plan = makePlan();
    const fetchMock = vi.fn(async () => sseResponse(runEvents(plan)));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PlannerWorkspace />);

    await user.click(screen.getByRole("button", { name: /commission plan/i }));

    expect(
      await screen.findByRole("heading", { name: /devil's advocate notes/i })
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/plan",
      expect.objectContaining({ method: "POST" })
    );
    expect(screen.getByRole("heading", { name: /schedule timeline/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /budget allocation/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /operations checklist/i })).toBeInTheDocument();
    expect(screen.getByText("Demo mode")).toBeInTheDocument();
    // The finished plan is saved for the next visit.
    expect(window.localStorage.getItem("agent-trio:last-plan")).toContain("Product Launch");
  });

  it("shows the server's error and lets the visitor go back to the brief", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "Rate limit exceeded." }, { status: 429 }))
    );
    const user = userEvent.setup();
    render(<PlannerWorkspace />);
    await user.click(screen.getByRole("button", { name: /commission plan/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Rate limit exceeded.");
    await user.click(within(alert).getByRole("button", { name: /back to the brief/i }));
    expect(await screen.findByRole("button", { name: /commission plan/i })).toBeInTheDocument();
  });

  it("reopens the last saved plan and applies a refinement", async () => {
    const plan = makePlan();
    saveLastPlan(plan);
    const refined = makePlan({
      refinements: [
        {
          instruction: "Add a photo booth for guests",
          summary: "Adds a photo booth",
          changedAreas: ["budget"],
          timestamp: new Date(0).toISOString(),
        },
      ],
    });
    const fetchMock = vi.fn(async () => sseResponse(runEvents(refined)));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PlannerWorkspace />);

    expect(await screen.findByText("Saved plan")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a photo booth for guests" }));
    await user.click(screen.getByRole("button", { name: /refine plan/i }));

    expect(await screen.findByText("Changes applied (1)")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/plan/refine", expect.anything());
  });

  it("keeps the plan and shows the error in the refine panel when a change fails", async () => {
    saveLastPlan(makePlan());
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => sseResponse([{ type: "error", message: "Could not apply that change." }]))
    );
    const user = userEvent.setup();
    render(<PlannerWorkspace />);
    await user.click(await screen.findByRole("button", { name: "Move dinner 30 minutes later" }));
    await user.click(screen.getByRole("button", { name: /refine plan/i }));

    expect(await screen.findByText("Could not apply that change.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /schedule timeline/i })).toBeInTheDocument();
  });
});

describe("AgentTrioStage", () => {
  it("shows each agent's state, progress and the execution trail", () => {
    render(
      <AgentTrioStage
        agents={{
          ...INITIAL_AGENTS,
          mastermind: { statusText: "Done splitting", stateLabel: "DONE" },
          workhorse: { statusText: "Drafting", stateLabel: "WORKING" },
        }}
        activeRevision={1}
        trail={["mastermind (rev 0): Done splitting"]}
        milestoneAnnouncement="Workhorse started Revision 1."
        isDemoMode
        isCached
      />
    );
    expect(screen.getByRole("heading", { name: /revision 1/i })).toBeInTheDocument();
    expect(screen.getByText("Done splitting")).toBeInTheDocument();
    expect(screen.getByText("WORKING")).toBeInTheDocument();
    expect(screen.getByText("Cached replay")).toBeInTheDocument();
    expect(screen.getByText("Workhorse started Revision 1.")).toBeInTheDocument();
    expect(screen.getByText("mastermind (rev 0): Done splitting")).toBeInTheDocument();
  });
});

describe("PlanOverview", () => {
  it("summarises a verified plan with stats and section links", () => {
    const plan = makePlan();
    render(<PlanOverview plan={plan} actions={<button type="button">Export</button>} />);
    expect(screen.getByText("Verified plan")).toBeInTheDocument();
    expect(screen.getByText("Passed first review")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /plan sections/i })).toBeInTheDocument();
    expect(screen.getByText(`${plan.schedule.length} slots`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
  });

  it("marks a plan that still needs review", () => {
    const plan = makePlan({
      approved: false,
      unresolvedIssues: [fixtureIssue],
      revisions: [
        {
          revision: 1,
          issues: [fixtureIssue],
          fixedAreas: ["budget"],
          timestamp: new Date(0).toISOString(),
        },
      ],
    });
    render(<PlanOverview plan={plan} actions={null} />);
    expect(screen.getByText("Needs review")).toBeInTheDocument();
    expect(screen.getByText("1 fix round")).toBeInTheDocument();
  });
});

describe("ExportToolbar downloads", () => {
  it("downloads the plan as JSON and as a calendar file", async () => {
    const createObjectURL = vi.fn(() => "blob:plan");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    const plan = makePlan();
    render(<ExportToolbar plan={plan} planId={getPlanId(plan)} onReset={() => {}} />);

    await user.click(screen.getByRole("button", { name: /download json/i }));
    await user.click(screen.getByRole("button", { name: /add to calendar/i }));
    expect(click).toHaveBeenCalledTimes(2);
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    click.mockRestore();
  });

  it("reports when the clipboard is unavailable", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
    const user = userEvent.setup();
    const plan = makePlan();
    render(<ExportToolbar plan={plan} planId={getPlanId(plan)} onReset={() => {}} />);
    await user.click(screen.getByRole("button", { name: /copy as text/i }));
    expect(
      await screen.findByRole("button", { name: /copy failed — use download/i })
    ).toBeInTheDocument();
  });
});
