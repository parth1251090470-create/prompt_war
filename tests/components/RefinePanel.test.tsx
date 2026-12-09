// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RefinePanel from "@/components/RefinePanel";

const renderPanel = (props: Partial<Parameters<typeof RefinePanel>[0]> = {}) => {
  const onRefine = props.onRefine ?? vi.fn(async () => true);
  render(
    <RefinePanel onRefine={onRefine} isRefining={false} error={null} history={[]} {...props} />
  );
  return { onRefine, user: userEvent.setup() };
};

const textbox = () => screen.getByRole("textbox", { name: /your change/i });
const submit = () => screen.getByRole("button", { name: /refine plan/i });

describe("RefinePanel", () => {
  it("enables the button only for a meaningful change request", async () => {
    const { user } = renderPanel();
    expect(submit()).toBeDisabled();
    await user.type(textbox(), "ok");
    expect(submit()).toBeDisabled();
    await user.type(textbox(), " go");
    expect(submit()).toBeEnabled();
  });

  it("fills the box from a suggestion and clears it after a successful change", async () => {
    const { onRefine, user } = renderPanel();
    await user.click(screen.getByRole("button", { name: "Cut the total budget by 15%" }));
    expect(textbox()).toHaveValue("Cut the total budget by 15%");
    await user.click(submit());
    expect(onRefine).toHaveBeenCalledWith("Cut the total budget by 15%");
    expect(textbox()).toHaveValue("");
  });

  it("keeps the text when the change fails, so it can be retried", async () => {
    const { user } = renderPanel({ onRefine: vi.fn(async () => false) });
    await user.type(textbox(), "Add a kids' corner");
    await user.click(submit());
    expect(textbox()).toHaveValue("Add a kids' corner");
  });

  it("announces errors and lists the changes already applied", () => {
    renderPanel({
      error: "The agents could not apply that change.",
      history: [
        {
          instruction: "Guest count went up by 30",
          summary: "More guests",
          changedAreas: ["schedule", "budget"],
          timestamp: new Date(0).toISOString(),
        },
      ],
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/could not apply/);
    expect(textbox()).toHaveAccessibleDescription(/could not apply/);
    expect(screen.getByText("Changes applied (1)")).toBeInTheDocument();
    expect(screen.getByText("\u201cGuest count went up by 30\u201d")).toBeInTheDocument();
  });

  it("shows progress and locks the form while the agents are refining", () => {
    renderPanel({ isRefining: true });
    expect(screen.getByRole("button", { name: /agents are updating the plan/i })).toBeDisabled();
    expect(textbox()).toBeDisabled();
  });
});
