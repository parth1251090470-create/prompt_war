"use client";

import { useEffect, useRef } from "react";
import { RippleField } from "@/lib/client/rippleField";

/** Where and how hard to ripple the background; nx and ny are fractions of the viewport. */
export interface RippleTriggerDetail {
  nx: number;
  ny: number;
  strength: number;
  accent?: boolean;
}

/**
 * Dispatches a ripple event to the full-viewport PondRippleCanvas.
 */
export function triggerPondRipple(detail: RippleTriggerDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<RippleTriggerDetail>("pond-ripple", { detail }));
}

/** Where each agent's card sits on screen, as a fraction of the viewport. */
const AGENT_RIPPLE_ORIGIN = {
  mastermind: { nx: 0.18, ny: 0.24 },
  workhorse: { nx: 0.34, ny: 0.44 },
  devils_advocate: { nx: 0.78, ny: 0.34 },
} as const;

/** Gap between Workhorse's three ripples, one per parallel section. */
const WORKHORSE_RIPPLE_STAGGER_MS = 90;
/** Where the three Workhorse drops land, relative to the origin (one per parallel task). */
const WORKHORSE_RIPPLE_OFFSETS = [
  [0, 0],
  [0.05, 0.04],
  [-0.02, 0.07],
] as const;

/**
 * Ripples the background when an agent starts, or when Devil's Advocate rules: Workhorse
 * sends three small ripples (its parallel sections), a send-back a strong accented one.
 */
export function triggerAgentRipple(
  agent: keyof typeof AGENT_RIPPLE_ORIGIN,
  isSendBack = false
): void {
  const origin = AGENT_RIPPLE_ORIGIN[agent];
  if (agent === "mastermind") {
    triggerPondRipple({ ...origin, strength: 220, accent: false });
  } else if (agent === "workhorse") {
    WORKHORSE_RIPPLE_OFFSETS.forEach(([dx, dy], idx) =>
      setTimeout(
        () =>
          triggerPondRipple({
            nx: origin.nx + dx,
            ny: origin.ny + dy,
            strength: 130,
            accent: false,
          }),
        idx * WORKHORSE_RIPPLE_STAGGER_MS
      )
    );
  } else {
    triggerPondRipple({ ...origin, strength: isSendBack ? 310 : 200, accent: isSendBack });
  }
}

/** The simulation runs at a quarter of the screen resolution, then the canvas is scaled up. */
const SCALE = 4;
const MIN_FIELD_SIZE = 64;
const FRAME_INTERVAL_MS = 16;
const POINTER_THROTTLE_MS = 35;

/**
 * Full-viewport water ripple background (decorative: aria-hidden, no pointer events).
 * Ripples come from the pointer and from agent events ("pond-ripple"). The animation
 * loop runs only while the water is moving and pauses in hidden tabs; it is off entirely
 * when the visitor prefers reduced motion.
 */
export default function PondRippleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const fieldSize = () => ({
      width: Math.max(MIN_FIELD_SIZE, Math.floor(window.innerWidth / SCALE)),
      height: Math.max(MIN_FIELD_SIZE, Math.floor(window.innerHeight / SCALE)),
    });
    const field = new RippleField(fieldSize().width, fieldSize().height);
    let image = ctx.createImageData(field.width, field.height);

    const resize = () => {
      const { width, height } = fieldSize();
      canvas.width = width;
      canvas.height = height;
      field.resize(width, height);
      image = ctx.createImageData(width, height);
    };
    resize();

    let rafId = 0;
    let lastFrame = 0;
    const frame = (ts: number) => {
      rafId = 0;
      if (document.hidden) return; // resumed by visibilitychange
      if (ts - lastFrame >= FRAME_INTERVAL_MS) {
        lastFrame = ts;
        if (!field.step(image.data)) {
          // Still water: clear and sleep until the next ripple.
          ctx.clearRect(0, 0, field.width, field.height);
          return;
        }
        ctx.putImageData(image, 0, 0);
      }
      rafId = window.requestAnimationFrame(frame);
    };
    const wake = () => {
      if (!rafId && !document.hidden) rafId = window.requestAnimationFrame(frame);
    };
    const drop = (nx: number, ny: number, radius: number, strength: number, accent = false) => {
      field.drop(nx, ny, radius, strength, accent);
      wake();
    };

    let lastMove = 0;
    const onMouseMove = (e: MouseEvent) => {
      const now = performance.now();
      if (now - lastMove < POINTER_THROTTLE_MS) return;
      lastMove = now;
      drop(e.clientX / window.innerWidth, e.clientY / window.innerHeight, 2, 110);
    };
    const onMouseDown = (e: MouseEvent) => {
      drop(e.clientX / window.innerWidth, e.clientY / window.innerHeight, 4, 260);
    };
    const onAgentRipple = (e: Event) => {
      const detail = (e as CustomEvent<RippleTriggerDetail>).detail;
      if (detail) {
        drop(detail.nx, detail.ny, detail.accent ? 5 : 4, detail.strength, Boolean(detail.accent));
      }
    };

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("pond-ripple", onAgentRipple);
    document.addEventListener("visibilitychange", wake);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("pond-ripple", onAgentRipple);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 h-screen w-screen"
    />
  );
}
