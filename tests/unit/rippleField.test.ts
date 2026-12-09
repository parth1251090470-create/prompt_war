import { describe, expect, it } from "vitest";
import { RippleField } from "@/lib/client/rippleField";
import { itemAt } from "@/tests/fixtures/itemAt";

const pixelsFor = (field: RippleField) => new Uint8ClampedArray(field.width * field.height * 4);

/** Runs steps until the water is still; returns how many it took. */
function settle(field: RippleField, pixels: Uint8ClampedArray, max = 5000): number {
  for (let i = 1; i <= max; i++) if (!field.step(pixels)) return i;
  return Infinity;
}

describe("RippleField", () => {
  it("stays still (and draws nothing) until something disturbs it", () => {
    const field = new RippleField(64, 64);
    const pixels = pixelsFor(field);
    expect(field.step(pixels)).toBe(false);
    expect(pixels.some((v) => v !== 0)).toBe(false);
  });

  it("spreads a drop as teal waves that die down on their own", () => {
    const field = new RippleField(64, 64);
    const pixels = pixelsFor(field);
    field.drop(0.5, 0.5, 4, 260);
    expect(field.step(pixels)).toBe(true);
    field.step(pixels);
    const drawn = Array.from({ length: pixels.length / 4 }, (_, i) => i * 4).filter(
      (p) => itemAt(pixels, p + 3) > 0
    );
    expect(drawn.length).toBeGreaterThan(0);
    const firstDrawn = itemAt(drawn, 0);
    expect(Array.from(pixels.subarray(firstDrawn, firstDrawn + 3))).toEqual([29, 77, 69]);
    expect(settle(field, pixels)).toBeLessThan(5000);
  });

  it("tints an accent drop vermilion", () => {
    const field = new RippleField(64, 64);
    const pixels = pixelsFor(field);
    field.drop(0.5, 0.5, 5, 310, true);
    field.step(pixels);
    field.step(pixels);
    let vermilion = 0;
    for (let p = 0; p < pixels.length; p += 4) {
      if (itemAt(pixels, p + 3) > 0 && pixels[p] === 217) vermilion++;
    }
    expect(vermilion).toBeGreaterThan(0);
  });

  it("ignores drops on the edge and resets on resize", () => {
    const field = new RippleField(64, 64);
    const pixels = pixelsFor(field);
    field.drop(0, 0, 1, 500);
    expect(field.step(pixels)).toBe(false);
    field.drop(0.5, 0.5, 4, 260);
    field.resize(80, 70);
    expect([field.width, field.height]).toEqual([80, 70]);
    expect(field.step(pixelsFor(field))).toBe(false);
  });
});
