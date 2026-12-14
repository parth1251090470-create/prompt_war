"use client";

import type { BudgetOutput, CurrencyCode } from "@/lib/schemas/event";

interface BudgetSplitProps {
  budget: BudgetOutput;
  totalBudget: number;
  currency: CurrencyCode;
  guests: number;
}

/** Chart colours, from the design tokens, cycled across budget lines. */
const SEGMENT_COLORS = [
  { stroke: "stroke-ink", fill: "bg-ink" },
  { stroke: "stroke-pond", fill: "bg-pond" },
  { stroke: "stroke-pond-soft", fill: "bg-pond-soft" },
  { stroke: "stroke-sage", fill: "bg-sage" },
  { stroke: "stroke-flame", fill: "bg-flame" },
] as const;

type SegmentColor = (typeof SEGMENT_COLORS)[number];

/** The colour of the idx-th budget category; the palette repeats after five. */
function segmentColor(idx: number): SegmentColor {
  return SEGMENT_COLORS[idx % SEGMENT_COLORS.length] ?? SEGMENT_COLORS[0];
}

/** The budget split as a donut chart and per-category bars, with per-guest cost and reserve. */
export default function BudgetSplit({ budget, totalBudget, currency, guests }: BudgetSplitProps) {
  const allocated = budget.items.reduce((sum, item) => sum + item.amount, 0);
  const perGuest = allocated / Math.max(1, guests);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const segments = budget.items.reduce<
    Array<{ key: string; dashArray: string; dashOffset: number; color: SegmentColor }>
  >((acc, item, idx) => {
    const share = allocated > 0 ? item.amount / allocated : 0;
    const strokeLen = share * circumference;
    const prevOffset = acc.reduce((sum, s) => sum + Number(s.dashArray.split(" ")[0]), 0);
    acc.push({
      key: `${item.category}-${idx}`,
      dashArray: `${strokeLen} ${circumference - strokeLen}`,
      dashOffset: -prevOffset,
      color: segmentColor(idx),
    });
    return acc;
  }, []);

  const remaining = Math.max(0, totalBudget - allocated);
  const usedPct = totalBudget > 0 ? Math.round((allocated / totalBudget) * 100) : 0;

  return (
    <section
      aria-labelledby="budget-heading"
      className="surface reveal-stagger reveal-delay-2 scroll-mt-24 p-6 sm:p-8"
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        <div className="md:col-span-4">
          <span className="section-index">02</span>
          <h2 id="budget-heading" className="font-display mt-3 text-3xl tracking-tight text-ink">
            Budget <span className="italic text-pond">Allocation</span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">
            Total allocated: {currency} {allocated.toLocaleString()} of {currency}{" "}
            {totalBudget.toLocaleString()} ({currency} {Math.round(perGuest).toLocaleString()} /
            guest).
          </p>

          <div className="mt-6 flex justify-center md:justify-start">
            <div className="relative">
              <svg
                width="188"
                height="188"
                viewBox="0 0 140 140"
                role="img"
                aria-label={`Budget distribution: ${usedPct}% of the total budget allocated`}
                className="-rotate-90"
              >
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="rgba(15,31,26,0.08)"
                  strokeWidth="14"
                />
                {segments.map((seg) => (
                  <circle
                    key={seg.key}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    className={seg.color.stroke}
                    strokeWidth="14"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-display text-3xl tracking-tight text-ink tabular-nums">
                  {usedPct}%
                </span>
                <span className="text-[11px] text-ink/60">of budget used</span>
              </div>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-white/60 px-3 py-2.5">
              <dt className="text-xs text-ink/60">Per guest</dt>
              <dd className="font-medium text-ink tabular-nums">
                {currency} {Math.round(perGuest).toLocaleString()}
              </dd>
            </div>
            <div className="rounded-xl bg-white/60 px-3 py-2.5">
              <dt className="text-xs text-ink/60">Unallocated</dt>
              <dd className="font-medium text-ink tabular-nums">
                {currency} {remaining.toLocaleString()}
              </dd>
            </div>
          </dl>

          {budget.contingencyNote && (
            <p className="mt-4 rounded-xl border border-flame/25 bg-flame/[0.05] px-3.5 py-2.5 text-xs leading-relaxed text-ink/80">
              <span className="font-medium text-alert">Safety buffer: </span>
              {budget.contingencyNote}
            </p>
          )}
        </div>

        <ul className="space-y-3 md:col-span-8">
          {budget.items.map((item, idx) => {
            const barColor = segmentColor(idx);
            const pct = totalBudget > 0 ? Math.min(100, (item.amount / totalBudget) * 100) : 0;
            return (
              <li
                key={`${item.category}-${idx}`}
                className="rounded-2xl border border-[rgba(15,31,26,0.08)] bg-white/55 px-4 py-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-3 w-3 rounded-full ${barColor.fill}`}
                    />
                    <h3 className="font-display text-xl text-ink">{item.category}</h3>
                  </div>
                  <p className="text-sm font-medium tabular-nums text-ink">
                    {currency} {item.amount.toLocaleString()}{" "}
                    <span className="font-mono-tech text-xs font-normal text-ink/55">
                      ({pct.toFixed(1)}%)
                    </span>
                  </p>
                </div>

                <div
                  className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[rgba(15,31,26,0.07)]"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barColor.fill}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <p className="mt-2 text-sm leading-relaxed text-ink/70">{item.rationale}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
