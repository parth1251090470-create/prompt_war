// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import PondRippleCanvas, {
  triggerAgentRipple,
  triggerPondRipple,
  type RippleTriggerDetail,
} from "@/components/PondRippleCanvas";
import PlannerHero from "@/components/PlannerHero";

function captureRipples() {
  const ripples: RippleTriggerDetail[] = [];
  const listener = (e: Event) => ripples.push((e as CustomEvent<RippleTriggerDetail>).detail);
  window.addEventListener("pond-ripple", listener);
  return { ripples, stop: () => window.removeEventListener("pond-ripple", listener) };
}

describe("pond ripples", () => {
  afterEach(() => vi.useRealTimers());

  it("dispatches a ripple event for the canvas", () => {
    const { ripples, stop } = captureRipples();
    triggerPondRipple({ nx: 0.5, ny: 0.5, strength: 100 });
    stop();
    expect(ripples).toEqual([{ nx: 0.5, ny: 0.5, strength: 100 }]);
  });

  it("gives each agent its own ripple: three for Workhorse, an accent for a send-back", () => {
    vi.useFakeTimers();
    const { ripples, stop } = captureRipples();
    triggerAgentRipple("mastermind");
    triggerAgentRipple("workhorse");
    vi.runAllTimers();
    triggerAgentRipple("devils_advocate", true);
    stop();
    expect(ripples).toHaveLength(5);
    expect(ripples.at(-1)).toMatchObject({ accent: true, strength: 310 });
  });

  it("renders a decorative canvas hidden from assistive technology", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { container } = render(<PondRippleCanvas />);
    const canvas = container.querySelector("canvas");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
  });
});

describe("PondRippleCanvas animation", () => {
  afterEach(() => vi.restoreAllMocks());

  /** A fake 2D context and a manual animation-frame queue. */
  function setupCanvas() {
    const ctx = {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
      clearRect: vi.fn(),
    };
    // getContext is overloaded per context type; the fake stands in for the 2D one.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    let queue: FrameRequestCallback[] = [];
    let now = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      queue.push(cb);
      return queue.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const runFrames = (max: number) => {
      let frames = 0;
      while (queue.length > 0 && frames < max) {
        const pending = queue;
        queue = [];
        now += 17;
        pending.forEach((cb) => cb(now));
        frames++;
      }
      return { frames, idle: queue.length === 0 };
    };
    return { ctx, runFrames, pending: () => queue.length };
  }

  it("animates only while the water moves, then sleeps until the next ripple", () => {
    const { ctx, runFrames, pending } = setupCanvas();
    const { unmount } = render(<PondRippleCanvas />);
    expect(pending()).toBe(0); // nothing to animate yet

    triggerAgentRipple("devils_advocate", true);
    expect(pending()).toBe(1);
    const run = runFrames(5000);
    expect(run.idle).toBe(true);
    expect(ctx.putImageData).toHaveBeenCalled();
    expect(ctx.clearRect).toHaveBeenCalled();

    // Pointer ripples wake it again.
    window.dispatchEvent(new MouseEvent("mousedown", { clientX: 200, clientY: 200 }));
    expect(pending()).toBe(1);
    unmount();
  }, 20_000);

  it("stays off when the visitor prefers reduced motion", () => {
    const { pending } = setupCanvas();
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    render(<PondRippleCanvas />);
    triggerPondRipple({ nx: 0.5, ny: 0.5, strength: 200 });
    expect(pending()).toBe(0);
  });
});

describe("PlannerHero", () => {
  it("introduces the three agents in order", () => {
    const { getAllByRole, getByRole } = render(<PlannerHero />);
    expect(getByRole("heading", { level: 1 })).toHaveTextContent(/checks its own work/);
    const agents = getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(agents).toEqual(["Mastermind", "Workhorse", "Devil's Advocate"]);
  });
});
