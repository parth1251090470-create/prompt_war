import type { CritiqueIssue, ScheduleSlot } from "@/lib/schemas/event";

const MINUTES_PER_DAY = 24 * 60;
const MAX_SLOT_DURATION_MINUTES = 16 * 60;

const MAX_QUOTED_TITLE = 40;

/**
 * Quotes a slot title for an issue message, shortened so that problem and
 * fix_instruction stay within the 300-character limit of the plan schema (titles may
 * be up to 120 characters).
 */
function quote(title: string): string {
  const t = title.trim();
  return `"${t.length > MAX_QUOTED_TITLE ? `${t.slice(0, MAX_QUOTED_TITLE - 1).trimEnd()}…` : t}"`;
}

/**
 * Parses "HH:MM" into minutes since 00:00 (0..1439).
 */
export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export interface NormalizedInterval {
  slot: ScheduleSlot;
  startAbs: number;
  endAbs: number;
}

/**
 * Unwraps a sequence of schedule slots onto a continuous timeline,
 * supporting events that cross midnight (e.g. 22:00 -> 01:30).
 */
export function normalizeTimeline(slots: ScheduleSlot[]): NormalizedInterval[] {
  let dayOffset = 0;
  let prevStartAbs = -1;

  return slots.map((slot) => {
    const rawStart = parseTimeToMinutes(slot.startTime);
    let rawEnd = parseTimeToMinutes(slot.endTime);

    if (prevStartAbs >= 0 && rawStart + dayOffset < prevStartAbs - 120) {
      // Crossed midnight into next day
      dayOffset += MINUTES_PER_DAY;
    }

    const startAbs = rawStart + dayOffset;
    if (rawEnd <= rawStart) {
      rawEnd += MINUTES_PER_DAY;
    }
    const endAbs = rawEnd + dayOffset;
    prevStartAbs = startAbs;

    return { slot, startAbs, endAbs };
  });
}

/**
 * Deterministic guardrail for event schedule.
 * Checks:
 * 1. Valid slot durations (> 0 and <= 16h)
 * 2. No overlapping slots (allowing midnight-crossing schedules)
 * 3. Total event window fits within a sane <= 24h span
 */
export function validateSchedule(slots: ScheduleSlot[]): CritiqueIssue[] {
  const issues: CritiqueIssue[] = [];

  if (slots.length < 2) {
    issues.push({
      severity: "high",
      area: "schedule",
      problem: "Schedule has fewer than 2 time slots.",
      fix_instruction:
        "Provide a complete chronological run-of-show with at least 4 distinct slots.",
      source: "validator",
    });
    return issues;
  }

  const intervals = normalizeTimeline(slots);

  for (const interval of intervals) {
    const duration = interval.endAbs - interval.startAbs;
    if (duration <= 0 || duration > MAX_SLOT_DURATION_MINUTES) {
      issues.push({
        severity: "high",
        area: "schedule",
        problem: `Slot ${quote(interval.slot.title)} (${interval.slot.startTime}–${interval.slot.endTime}) has an unrealistic duration (${duration} min).`,
        fix_instruction: `Adjust ${quote(interval.slot.title)} to a realistic positive duration under 16 hours.`,
        source: "validator",
      });
    }
  }

  // Sort by startAbs to detect any overlap regardless of input ordering. Compare each
  // slot with the latest-ending slot so far, not just its neighbour: a long slot
  // (e.g. 15:45–22:00) overlaps every later slot it covers.
  const sorted = [...intervals].sort((a, b) => a.startAbs - b.startAbs);
  let latest = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr.startAbs < latest.endAbs) {
      const longer = curr.endAbs - curr.startAbs > latest.endAbs - latest.startAbs ? curr : latest;
      issues.push({
        severity: "high",
        area: "schedule",
        problem: `Schedule overlap: ${quote(latest.slot.title)} (${latest.slot.startTime}–${latest.slot.endTime}) overlaps with ${quote(curr.slot.title)} (${curr.slot.startTime}–${curr.slot.endTime}).`,
        fix_instruction: `Start ${quote(curr.slot.title)} at or after ${latest.slot.endTime}, or shorten ${quote(latest.slot.title)}. If ${quote(longer.slot.title)} runs all along (e.g. livestream, security), drop it as a slot and mention it in the notes of the slots it spans.`,
        source: "validator",
      });
    }
    if (curr.endAbs > latest.endAbs) latest = curr;
  }

  const minStart = sorted[0].startAbs;
  const maxEnd = Math.max(...sorted.map((s) => s.endAbs));
  const totalSpan = maxEnd - minStart;

  if (totalSpan > MINUTES_PER_DAY) {
    issues.push({
      severity: "high",
      area: "schedule",
      problem: `Total schedule span is ${Math.round((totalSpan / 60) * 10) / 10} hours, exceeding a single 24-hour event window.`,
      fix_instruction:
        "Compress the schedule so all slots fit within a continuous 24-hour event window.",
      source: "validator",
    });
  }

  return issues;
}
