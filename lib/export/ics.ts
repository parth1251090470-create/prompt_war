import type { FinalPlan } from "@/lib/schemas/event";
import { normalizeTimeline } from "@/lib/validators/schedule";
import { shiftDate } from "@/lib/dates";

/**
 * Builds an iCalendar (RFC 5545) file for a plan:
 * - one all-day event per checklist task on its due date,
 * - one timed event per run-of-show slot on the event day (and the next day for
 *   slots after midnight).
 * Times are "floating" local times, so they show at the same clock time in any
 * calendar app, matching how the run-of-show is written.
 */
export function buildPlanIcs(plan: FinalPlan, uidPrefix: string, now: Date = new Date()): string {
  const { input } = plan;
  const stamp = formatUtcStamp(now);
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The Agent Trio//Event Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(`${input.eventType} — plan`)}`,
  ];

  for (const item of plan.checklist) {
    const dueDate = shiftDate(input.date, -item.dueDaysBefore);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uidPrefix}-task-${sanitizeUidPart(item.id)}@agent-trio`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(dueDate)}`,
      `DTEND;VALUE=DATE:${compactDate(shiftDate(dueDate, 1))}`,
      `SUMMARY:${escapeText(`[${input.eventType}] ${item.task}`)}`,
      `DESCRIPTION:${escapeText(
        `${item.priority === "essential" ? "Essential" : "Recommended"} · ${item.category.replace("_", " ")} · ${item.quantityHint}`
      )}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT"
    );
  }

  normalizeTimeline(plan.schedule).forEach((interval, idx) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uidPrefix}-slot-${idx + 1}@agent-trio`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${floatingDateTime(input.date, interval.startAbs)}`,
      `DTEND:${floatingDateTime(input.date, interval.endAbs)}`,
      `SUMMARY:${escapeText(`${interval.slot.title} — ${input.eventType}`)}`,
      `DESCRIPTION:${escapeText(`${interval.slot.owner}: ${interval.slot.notes}`)}`,
      ...(input.location ? [`LOCATION:${escapeText(input.location)}`] : []),
      "END:VEVENT"
    );
  });

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Escapes TEXT values (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Folds content lines longer than 75 octets (RFC 5545 §3.1), never splitting a character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    // Continuation lines start with a space, which counts toward their 75 octets.
    const limit = parts.length === 0 ? 75 : 74;
    if (currentBytes + charBytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
    }
    current += char;
    currentBytes += charBytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function compactDate(ymd: string): string {
  return ymd.replace(/-/g, "");
}

function floatingDateTime(eventDate: string, minutesFromEventDayMidnight: number): string {
  const dayOffset = Math.floor(minutesFromEventDayMidnight / (24 * 60));
  const minutes = minutesFromEventDayMidnight - dayOffset * 24 * 60;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${compactDate(shiftDate(eventDate, dayOffset))}T${hh}${mm}00`;
}

function formatUtcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function sanitizeUidPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_");
}
