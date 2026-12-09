"use client";

import { useState, type ButtonHTMLAttributes, type PointerEvent } from "react";

/** How far the button follows the pointer, and the most it may move (px). */
const PULL = { x: 0.14, y: 0.18 } as const;
const MAX_SHIFT = { x: 8, y: 6 } as const;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * A button that leans slightly toward the pointer. The effect is off when the visitor
 * prefers reduced motion.
 */
export default function MagneticButton({
  style,
  onPointerMove,
  onPointerLeave,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const [shift, setShift] = useState({ x: 0, y: 0 });

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(event);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setShift({
      x: clamp((event.clientX - (rect.left + rect.width / 2)) * PULL.x, MAX_SHIFT.x),
      y: clamp((event.clientY - (rect.top + rect.height / 2)) * PULL.y, MAX_SHIFT.y),
    });
  };

  const handlePointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
    onPointerLeave?.(event);
    setShift({ x: 0, y: 0 });
  };

  return (
    <button
      {...props}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ ...style, transform: `translate3d(${shift.x}px, ${shift.y}px, 0)` }}
    />
  );
}
