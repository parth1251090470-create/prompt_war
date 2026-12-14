// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NavLink from "@/components/NavLink";

vi.mock("next/navigation", () => ({ usePathname: () => "/about" }));

describe("NavLink", () => {
  it("marks only the link to the open page as current", () => {
    render(
      <nav>
        <NavLink href="/">Planner</NavLink>
        <NavLink href="/about">How it works</NavLink>
      </nav>
    );
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: "Planner" })).not.toHaveAttribute("aria-current");
  });
});
