// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EventForm from "@/components/EventForm";

const setup = () => {
  const onSubmit = vi.fn();
  render(<EventForm onSubmit={onSubmit} isSubmitting={false} />);
  return { onSubmit, user: userEvent.setup() };
};

const guestsField = () => screen.getByLabelText("Guests", { exact: true });

describe("EventForm", () => {
  it("submits the default brief as a validated event input", async () => {
    const { onSubmit, user } = setup();
    await user.click(screen.getByRole("button", { name: /commission plan/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      eventType: "Product Launch",
      budget: 250000,
      currency: "INR",
      guests: 120,
      startTime: "18:00",
    });
  });

  it("shows an accessible error and does not submit an invalid guest count", async () => {
    const { onSubmit, user } = setup();
    await user.clear(guestsField());
    await user.type(guestsField(), "0");
    await user.click(screen.getByRole("button", { name: /commission plan/i }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 1 guest/i);
    expect(guestsField()).toHaveAttribute("aria-invalid", "true");
    expect(guestsField()).toHaveAccessibleDescription(/at least 1 guest/i);
  });

  it("lets the visitor pick a preset with the chips and type a custom event type", async () => {
    const { onSubmit, user } = setup();
    const weddingChip = screen.getByRole("button", { name: "Wedding Reception" });
    await user.click(weddingChip);
    expect(weddingChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Event type")).toHaveValue("Wedding Reception");

    await user.click(screen.getByRole("button", { name: "Something else" }));
    await user.type(screen.getByLabelText("Custom event type"), "Rooftop Jazz Night");
    await user.click(screen.getByRole("button", { name: /commission plan/i }));
    expect(onSubmit.mock.calls[0]?.[0].eventType).toBe("Rooftop Jazz Night");
  });

  it("updates the per-guest hint and appends requirement suggestions once", async () => {
    const { user } = setup();
    expect(screen.getByText("≈ ₹2,083 per guest")).toBeInTheDocument();
    await user.clear(guestsField());
    await user.type(guestsField(), "100");
    expect(screen.getByText("≈ ₹2,500 per guest")).toBeInTheDocument();

    const requirements = screen.getByLabelText(/special requirements/i);
    await user.click(screen.getByRole("button", { name: "No alcohol" }));
    await user.click(screen.getByRole("button", { name: "Live music" }));
    await user.click(screen.getByRole("button", { name: "No alcohol" }));
    expect(requirements).toHaveValue("No alcohol, Live music");
  });

  it("disables the submit button while the agents are working", () => {
    render(<EventForm onSubmit={vi.fn()} isSubmitting />);
    const button = screen.getByRole("button", { name: /convening trio/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });
});

describe("EventForm details", () => {
  it("submits the currency, arrival time, location and requirements", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<EventForm onSubmit={onSubmit} isSubmitting={false} />);

    await user.selectOptions(screen.getByLabelText("Currency"), "USD");
    expect(screen.getByLabelText(/total budget/i)).toBeInTheDocument();
    expect(screen.getByText(/Total budget \(\$\)/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Event type"), "Art Exhibition");
    const time = screen.getByLabelText("Guests arrive at");
    await user.clear(time);
    await user.type(time, "19:30");
    await user.type(screen.getByLabelText(/city or venue/i), "Pune");
    await user.type(screen.getByLabelText(/special requirements/i), "Vegan menu");
    await user.click(screen.getByRole("button", { name: /commission plan/i }));

    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      eventType: "Art Exhibition",
      currency: "USD",
      startTime: "19:30",
      location: "Pune",
      requirements: "Vegan menu",
    });
  });

  it("rejects a date in the past", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<EventForm onSubmit={onSubmit} isSubmitting={false} />);
    const date = screen.getByLabelText("Date");
    await user.clear(date);
    await user.type(date, "2001-01-01");
    expect(screen.getByText("This date has passed.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /commission plan/i }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(date).toHaveAccessibleDescription(/cannot be in the past/i);
  });

  it("fills the stress test preset via keyboard without auto-submitting, then submits cleanly", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<EventForm onSubmit={onSubmit} isSubmitting={false} />);

    const stressBtn = screen.getByRole("button", { name: /load stress test/i });
    stressBtn.focus();
    await user.keyboard("{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Custom event type")).toHaveValue("Stress Test Gala");
    expect(screen.getByLabelText(/total budget/i)).toHaveValue(120000);
    expect(screen.getByLabelText("Guests")).toHaveValue(250);

    await user.click(screen.getByRole("button", { name: /commission plan/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      eventType: "Stress Test Gala",
      budget: 120000,
      guests: 250,
      startTime: "21:00",
    });
  });
});
