import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// jsdom has no matchMedia; components use it to respect prefers-reduced-motion.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// jsdom has no 2D canvas (and logs "Not implemented" when asked for one). Report no
// context, as a browser without canvas support would; the ripple background then stays
// off. Tests that need a context spy on getContext themselves.
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (() => null) as HTMLCanvasElement["getContext"];
}

// React Testing Library unmounts rendered trees after each test only when Vitest globals
// are on; they are off here, so clean up explicitly (component tests run in jsdom).
afterEach(async () => {
  if (typeof document === "undefined") return;
  const { cleanup } = await import("@testing-library/react");
  const { clearLastPlan } = await import("@/lib/planStorage");
  cleanup();
  // planStorage also keeps an in-memory copy (its fallback when storage is blocked).
  clearLastPlan();
  window.localStorage.clear();
});
