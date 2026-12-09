// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MagneticButton from "@/components/MagneticButton";

describe("MagneticButton", () => {
  afterEach(() => vi.restoreAllMocks());

  const renderButton = () => {
    const onPointerMove = vi.fn();
    const onPointerLeave = vi.fn();
    render(
      <MagneticButton onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
        Go
      </MagneticButton>
    );
    const button = screen.getByRole("button", { name: "Go" });
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
    } as DOMRect);
    return { button, onPointerMove, onPointerLeave };
  };

  /** The [x, y] pixel shift in a translate3d() transform. */
  const shiftOf = (el: HTMLElement) =>
    (el.style.transform.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);

  it("leans toward the pointer within a small limit and settles when it leaves", () => {
    const { button, onPointerMove, onPointerLeave } = renderButton();
    fireEvent.pointerMove(button, { clientX: 100, clientY: 40 });
    const [x, y] = shiftOf(button);
    expect(x).toBeCloseTo(7);
    expect(y).toBeCloseTo(3.6);
    fireEvent.pointerMove(button, { clientX: 1000, clientY: 1000 });
    expect(button.style.transform).toBe("translate3d(8px, 6px, 0)");
    fireEvent.pointerLeave(button);
    expect(button.style.transform).toBe("translate3d(0px, 0px, 0)");
    expect(onPointerMove).toHaveBeenCalledTimes(2);
    expect(onPointerLeave).toHaveBeenCalledTimes(1);
  });

  it("does not move when the visitor prefers reduced motion", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const { button } = renderButton();
    fireEvent.pointerMove(button, { clientX: 100, clientY: 40 });
    expect(button.style.transform).toBe("translate3d(0px, 0px, 0)");
  });
});
