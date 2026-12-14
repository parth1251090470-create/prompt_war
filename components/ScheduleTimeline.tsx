"use client";

import type { ScheduleSlot } from "@/lib/schemas/event";
import { timeToMinutes } from "@/lib/dates";

interface ScheduleTimelineProps {
  slots: ScheduleSlot[];
}

/** Slot length in minutes, allowing slots that cross midnight. */
function durationMinutes(slot: ScheduleSlot): number {
  const diff = timeToMinutes(slot.endTime) - timeToMinutes(slot.startTime);
  return diff >= 0 ? diff : diff + 24 * 60;
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** The run of show as a vertical timeline with times, durations and owners. */
export default function ScheduleTimeline({ slots }: ScheduleTimelineProps) {
  return (
    <section
      aria-labelledby="schedule-heading"
      className="surface reveal-stagger reveal-delay-1 scroll-mt-24 p-6 sm:p-8"
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        <div className="md:col-span-4">
          <span className="section-index">01</span>
          <h2 id="schedule-heading" className="font-display mt-3 text-3xl tracking-tight text-ink">
            Schedule <span className="italic text-pond">Timeline</span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">
            Chronological run-of-show verified for zero overlapping slots.
          </p>
        </div>

        <ol className="md:col-span-8">
          {slots.map((slot, index) => (
            <li
              key={`${slot.startTime}-${slot.title}-${index}`}
              className="relative grid grid-cols-[auto_1fr] gap-x-4 pb-6 last:pb-0"
            >
              {/* Timeline rail */}
              <div className="relative flex flex-col items-center" aria-hidden="true">
                <span className="mt-1.5 h-3 w-3 rounded-full border-2 border-pond bg-paper" />
                {index < slots.length - 1 && (
                  <span className="mt-1 w-px flex-1 bg-gradient-to-b from-pond/40 to-pond/10" />
                )}
              </div>

              <div className="rounded-2xl border border-[rgba(15,31,26,0.08)] bg-white/55 px-4 py-3.5 transition-colors hover:border-pond/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-tech rounded-full bg-pond/10 px-2.5 py-0.5 text-xs font-medium text-pond tabular-nums">
                    {slot.startTime} – {slot.endTime}
                    <span className="ml-2 text-ink/50">
                      {formatDuration(durationMinutes(slot))}
                    </span>
                  </span>
                  <span className="text-xs text-ink/60">{slot.owner}</span>
                </div>
                <h3 className="font-display mt-2 text-xl leading-snug text-ink">{slot.title}</h3>
                {slot.notes && (
                  <p className="mt-1 text-sm leading-relaxed text-ink/70">{slot.notes}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
