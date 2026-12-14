"use client";

import { useMemo } from "react";
import type { ChecklistCategory, ChecklistItem } from "@/lib/schemas/event";
import { daysBetween, formatDisplayDate, shiftDate } from "@/lib/dates";
import { saveChecklistProgress } from "@/lib/planStorage";
import { useChecklistProgress, useLocalToday } from "@/lib/usePlanStorage";

interface ChecklistSectionProps {
  items: ChecklistItem[];
  eventDate: string;
  planId: string;
}

const CATEGORY_LABEL: Record<ChecklistCategory, string> = {
  food: "Food & drink",
  seating: "Seating",
  venue: "Venue",
  logistics: "Logistics",
  safety: "Safety",
  av_tech: "AV & tech",
  guest_exp: "Guest experience",
};

type DeadlineState = "overdue" | "today" | "soon" | "upcoming";

const DEADLINE_LABEL: Record<DeadlineState, string> = {
  overdue: "Overdue",
  today: "Due today",
  soon: "Due soon",
  upcoming: "",
};

function deadlineState(dueDate: string, today: string): DeadlineState {
  const daysLeft = daysBetween(today, dueDate);
  if (daysLeft < 0) return "overdue";
  if (daysLeft === 0) return "today";
  if (daysLeft <= 3) return "soon";
  return "upcoming";
}

/** The operations checklist, sorted by deadline, with saved ticks and a progress bar. */
export default function ChecklistSection({ items, eventDate, planId }: ChecklistSectionProps) {
  // Saved progress and the visitor's date come from the browser (absent during SSR).
  const checked = useChecklistProgress(planId);
  const today = useLocalToday();

  const toggle = (id: string) => {
    saveChecklistProgress(planId, { ...checked, [id]: !checked[id] });
  };

  // Earliest deadline first; essential before recommended on the same day.
  const sorted = useMemo(
    () =>
      [...items].sort(
        (a, b) =>
          b.dueDaysBefore - a.dueDaysBefore ||
          Number(b.priority === "essential") - Number(a.priority === "essential")
      ),
    [items]
  );

  const completedCount = items.filter((item) => checked[item.id]).length;
  const overdueCount = today
    ? items.filter(
        (item) =>
          !checked[item.id] &&
          deadlineState(shiftDate(eventDate, -item.dueDaysBefore), today) === "overdue"
      ).length
    : 0;

  const donePct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  return (
    <section
      aria-labelledby="checklist-heading"
      className="surface reveal-stagger reveal-delay-3 scroll-mt-24 p-6 sm:p-8"
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        <div className="md:col-span-4">
          <span className="section-index">03</span>
          <h2 id="checklist-heading" className="font-display mt-3 text-3xl tracking-tight text-ink">
            Operations <span className="italic text-pond">Checklist</span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">
            Guest-scaled logistics, ordered by deadline. {completedCount} of {items.length}{" "}
            completed.
          </p>

          <div className="mt-5 rounded-2xl bg-white/60 p-4">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-3xl tracking-tight text-ink tabular-nums">
                {donePct}%
              </span>
              <span className="text-xs text-ink/60">done</span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[0.08]"
              role="progressbar"
              aria-label="Checklist progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={donePct}
            >
              <div
                className="h-full rounded-full bg-pond transition-[width] duration-500"
                style={{ width: `${donePct}%` }}
              />
            </div>
          </div>

          {overdueCount > 0 && (
            <p className="mt-3 rounded-xl border border-flame/30 bg-flame/[0.06] px-3.5 py-2.5 text-sm font-medium text-alert">
              {overdueCount} open task(s) are past their deadline — do these first.
            </p>
          )}
          <p className="mt-3 text-xs text-ink/55">Progress is saved in this browser.</p>
        </div>

        <ul className="space-y-2 md:col-span-8">
          {sorted.map((item) => {
            const isDone = Boolean(checked[item.id]);
            const dueDate = shiftDate(eventDate, -item.dueDaysBefore);
            const state = today && !isDone ? deadlineState(dueDate, today) : "upcoming";
            const dueText =
              item.dueDaysBefore === 0
                ? "event day"
                : `${item.dueDaysBefore} day${item.dueDaysBefore === 1 ? "" : "s"} before`;
            return (
              <li key={item.id}>
                <label
                  className={`flex min-h-[44px] cursor-pointer items-start gap-3.5 rounded-2xl border px-4 py-3.5 transition-colors ${
                    isDone
                      ? "border-transparent bg-pond/[0.05]"
                      : "border-[rgba(15,31,26,0.08)] bg-white/55 hover:border-pond/30"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggle(item.id)}
                    className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-pond"
                  />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span
                        className={`text-[0.95rem] leading-snug ${
                          isDone ? "text-ink/45 line-through" : "text-ink"
                        }`}
                      >
                        {item.task}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {DEADLINE_LABEL[state] && (
                          <span
                            className={`pill ${state === "soon" ? "pill-teal" : "pill-solid-red"}`}
                          >
                            {DEADLINE_LABEL[state]}
                          </span>
                        )}
                        <span
                          className={`pill ${item.priority === "essential" ? "pill-red" : "pill-muted"}`}
                        >
                          {item.priority}
                        </span>
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-ink/60">
                      {CATEGORY_LABEL[item.category]} · {item.quantityHint} ·{" "}
                      <span className="font-medium text-ink/75">
                        Due {formatDisplayDate(dueDate)}
                      </span>{" "}
                      ({dueText})
                    </p>
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
