// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import VendorMessagesPanel from "@/components/VendorMessagesPanel";
import { makePlan } from "@/tests/fixtures/plan";

describe("VendorMessagesPanel", () => {
  it("renders all three vendor templates with WhatsApp links and copies text", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const plan = makePlan();

    render(<VendorMessagesPanel plan={plan} />);

    expect(screen.getByRole("heading", { name: /vendor outreach/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Caterer" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Venue" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Decorator & AV" })).toBeInTheDocument();

    const waLink = screen.getByRole("link", { name: /share caterer message on whatsapp/i });
    expect(waLink).toHaveAttribute("href", expect.stringMatching(/^https:\/\/wa\.me\/\?text=/));

    await user.click(screen.getByRole("button", { name: /copy caterer message/i }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Caterer message copied to clipboard.")).toBeInTheDocument();
  });

  it("handles clipboard failure gracefully without throwing", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Denied"));
    render(<VendorMessagesPanel plan={makePlan()} />);

    await user.click(screen.getByRole("button", { name: /copy venue message/i }));
    expect(screen.getByText("Copy failed")).toBeInTheDocument();
    expect(
      screen.getByText(/Could not copy Venue message; select the text manually\./)
    ).toBeInTheDocument();
  });
});
