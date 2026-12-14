/**
 * Height-map water ripple simulation behind the pond background. Pure: it knows nothing
 * of the canvas, so it can be tested and reused.
 */

/** How much of a wave survives each step. */
const DAMPING = 0.968;
/** How quickly the vermilion send-back tint spreads and fades. */
const ACCENT_DIFFUSION = 0.242;
/** Below this the water counts as still, and nothing is drawn. */
const ENERGY_THRESHOLD = 0.35;
/** Tint the accent map needs before a pixel is drawn in vermilion. */
const ACCENT_THRESHOLD = 0.06;

/** RGB of the two tints (pond teal and the Devil's Advocate vermilion). */
const TEAL = [29, 77, 69] as const;
const VERMILION = [217, 78, 40] as const;
const MAX_ALPHA = { teal: 28, vermilion: 42 } as const;

/** Reads one cell of a height or tint map; cells outside the map are still water. */
function cell(map: Float32Array, i: number): number {
  return map[i] ?? 0;
}

/** Two height maps and a tint map that together simulate ripples on water. */
export class RippleField {
  width = 0;
  height = 0;
  private prev = new Float32Array(0);
  private curr = new Float32Array(0);
  private accent = new Float32Array(0);

  constructor(width: number, height: number) {
    this.resize(width, height);
  }

  /** Resets the field to a new size (still water). */
  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const size = width * height;
    this.prev = new Float32Array(size);
    this.curr = new Float32Array(size);
    this.accent = new Float32Array(size);
  }

  /**
   * Drops a disturbance at (nx, ny), given as fractions of the width and height.
   * An accent drop also tints the area vermilion.
   */
  drop(nx: number, ny: number, radius: number, strength: number, accent = false): void {
    const { width, height } = this;
    const cx = Math.floor(nx * width);
    const cy = Math.floor(ny * height);
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      const y = cy + dy;
      if (y <= 1 || y >= height - 1) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        if (x <= 1 || x >= width - 1) continue;
        const dist2 = dx * dx + dy * dy;
        if (dist2 > r2) continue;
        const falloff = 1 - Math.sqrt(dist2) / (radius + 0.5);
        const idx = y * width + x;
        this.prev[idx] = cell(this.prev, idx) + strength * falloff;
        if (accent) this.accent[idx] = Math.min(1, cell(this.accent, idx) + falloff * 0.9);
      }
    }
  }

  /**
   * Advances the waves one step and paints them into `pixels` (RGBA, width × height).
   * Returns false once the water is still, so the caller can stop animating.
   */
  step(pixels: Uint8ClampedArray): boolean {
    const { width, height, prev, curr, accent } = this;
    let hasEnergy = false;

    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const i = row + x;
        const value =
          ((cell(prev, i - 1) + cell(prev, i + 1) + cell(prev, i - width) + cell(prev, i + width)) *
            0.5 -
            cell(curr, i)) *
          DAMPING;
        curr[i] = value;
        const tint =
          (cell(accent, i - 1) +
            cell(accent, i + 1) +
            cell(accent, i - width) +
            cell(accent, i + width)) *
          ACCENT_DIFFUSION;
        accent[i] = tint;

        const slope =
          cell(curr, i + 1) - cell(curr, i - 1) + (cell(curr, i + width) - cell(curr, i - width));
        const p = i * 4;
        if (Math.abs(slope) <= ENERGY_THRESHOLD && Math.abs(value) <= ENERGY_THRESHOLD) {
          pixels[p + 3] = 0;
          continue;
        }
        hasEnergy = true;
        const intensity = Math.min(MAX_ALPHA.teal, Math.abs(slope) * 0.22);
        const isAccent = tint > ACCENT_THRESHOLD;
        const [r, g, b] = isAccent ? VERMILION : TEAL;
        pixels[p] = r;
        pixels[p + 1] = g;
        pixels[p + 2] = b;
        pixels[p + 3] = isAccent
          ? Math.min(MAX_ALPHA.vermilion, Math.floor(intensity * 1.45))
          : Math.min(MAX_ALPHA.teal, Math.floor(intensity));
      }
    }

    this.prev = curr;
    this.curr = prev;
    return hasEnergy;
  }
}
