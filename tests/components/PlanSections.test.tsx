// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChecklistSection from "@/components/ChecklistSection";
import DevilsAdvocatePanel from "@/components/DevilsAdvocatePanel";
import BudgetSplit from "@/components/BudgetSplit";
import PlanOverview from "@/components/PlanOverview";
import ScheduleTimeline from "@/components/ScheduleTimeline";
import ExportToolbar from "@/components/ExportToolbar";
import FormField from "@/components/FormField";
import { fixtureIssue, makePlan } from "@/tests/fixtures/plan";
import { getPlanId } from "@/lib/planStorage";
import { itemAt } from "@/tests/fixtures/itemAt";

describe("ChecklistSection", () => {
  it("ticks tasks, shows progress and keeps it after a reload", async () => {
    const plan = makePlan();
    const planId = getPlanId(plan);
    const user = userEvent.setup();
    const { unmount } = render(
      <ChecklistSection items={plan.checklist} eventDate={plan.input.date} planId={planId} />
    );

    const progress = screen.getByRole("progressbar", { name: /checklist progress/i });
    expect(progress).toHaveAttribute("aria-valuenow", "0");
    const first = itemAt(screen.getAllByRole("checkbox"), 0);
    await user.click(first);
    expect(first).toBeChecked();
    expect(Number(progress.getAttribute("aria-valuenow"))).toBeGreaterThan(0);

    unmount();
    render(<ChecklistSection items={plan.checklist} eventDate={plan.input.date} planId={planId} />);
    expect(screen.getAllByRole("checkbox")[0]).toBeChecked();
  });
});

describe("DevilsAdvocatePanel", () => {
  it("shows an approved plan with Before -> After diffs and accessible issue toggle", async () => {
    const user = userEvent.setup();
    render(
      <DevilsAdvocatePanel
        approved
        summary="All guardrails passed."
        unresolvedIssues={[]}
        revisions={[
          {
            revision: 1,
            issues: [fixtureIssue],
            fixedAreas: ["budget"],
            timestamp: new Date(0).toISOString(),
          },
        ]}
      />
    );
    expect(screen.getByText(/approved and ready to use/i)).toBeInTheDocument();
    expect(screen.getByText("Before")).toBeInTheDocument();
    expect(screen.getByText("After")).toBeInTheDocument();
    expect(screen.getByText(fixtureIssue.problem)).toBeInTheDocument();
    expect(screen.getByText("Fixed")).toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: /view 1 budget issue details/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/Source: Code Guardrail/)).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Source: Code Guardrail/)).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("shows a clear message when approved on the first pass with zero revisions", () => {
    render(
      <DevilsAdvocatePanel
        approved
        summary="Clean first draft."
        unresolvedIssues={[]}
        revisions={[]}
      />
    );
    expect(screen.getByText(/approved and ready to use/i)).toBeInTheDocument();
    expect(screen.getByText(/without requiring a send-back revision/i)).toBeInTheDocument();
  });

  it("flags a plan that still needs human review and lists open issues", () => {
    render(
      <DevilsAdvocatePanel
        approved={false}
        summary="One issue left."
        unresolvedIssues={[{ ...fixtureIssue, source: "devils_advocate" }]}
        revisions={[]}
      />
    );
    expect(
      screen.getByRole("heading", { name: /not approved — needs human review/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Source: LLM Critic/)).toBeInTheDocument();
  });
});

describe("BudgetSplit and ScheduleTimeline", () => {
  it("summarises the budget with an accessible chart", () => {
    const plan = makePlan();
    render(
      <BudgetSplit
        budget={plan.budget}
        totalBudget={plan.input.budget}
        currency={plan.input.currency}
        guests={plan.input.guests}
      />
    );
    expect(screen.getByRole("heading", { name: /budget allocation/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /of the total budget allocated/i })).toBeInTheDocument();
    for (const item of plan.budget.items) {
      expect(screen.getByRole("heading", { name: item.category })).toBeInTheDocument();
    }
  });

  it("lists every schedule slot in order", () => {
    const plan = makePlan();
    render(<ScheduleTimeline slots={plan.schedule} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(plan.schedule.length);
    expect(items[0]).toHaveTextContent(itemAt(plan.schedule, 0).title);
  });
});

describe("ExportToolbar", () => {
  it("copies the plan as text, announces it, and starts over on request", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    const onReset = vi.fn();
    const plan = makePlan();
    render(<ExportToolbar plan={plan} planId={getPlanId(plan)} onReset={onReset} />);

    await user.click(screen.getByRole("button", { name: /copy as text/i }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Product Launch"));
    expect(await screen.findByRole("button", { name: "Copied text" })).toBeInTheDocument();
    expect(screen.getByText("Plan copied to clipboard.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /plan another event/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe("FormField", () => {
  it("links the control to its hint, or to its error when there is one", () => {
    const { rerender } = render(
      <FormField id="f" label="Name" hint="Your full name">
        {(control) => <input {...control} />}
      </FormField>
    );
    const input = screen.getByLabelText("Name");
    expect(input).toHaveAccessibleDescription("Your full name");
    expect(input).toHaveAttribute("aria-invalid", "false");

    rerender(
      <FormField id="f" label="Name" hint="Your full name" error="Name is required." optional>
        {(control) => <input {...control} />}
      </FormField>
    );
    expect(screen.getByLabelText(/Name/)).toHaveAccessibleDescription("Name is required.");
    expect(screen.getByLabelText(/Name/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("(optional)")).toBeInTheDocument();
  });
});

describe("PlanOverview health score", () => {
  it("displays the health score badge for verified and needs-review plans", () => {
    const plan = makePlan();
    const { rerender } = render(<PlanOverview plan={plan} actions={<div />} />);
    expect(screen.getByText(/Health 100\/100 · Excellent/)).toBeInTheDocument();

    rerender(
      <PlanOverview
        plan={makePlan({ approved: false, unresolvedIssues: [fixtureIssue] })}
        actions={<div />}
      />
    );
    expect(screen.getByText(/Needs attention/)).toBeInTheDocument();
    expect(screen.queryByText(/Health 100\/100/)).not.toBeInTheDocument();
  });
});
