import type { ChecklistItem, CritiqueIssue } from "@/lib/schemas/event";

/**
 * Deterministic guardrail for guest-count-sensitive checklist coverage.
 * Checks:
 * 1. Food/catering coverage
 * 2. Seating/layout coverage
 * 3. Venue/logistics coverage
 * 4. Safety/crowd management coverage when guests >= 50
 * 5. Guest-count scaling hints for multi-guest events
 * 6. Deadlines that are still reachable: no dueDaysBefore beyond the days left until
 *    the event (such a deadline is already in the past)
 */
export function validateChecklist(
  items: ChecklistItem[],
  guests: number,
  daysUntilEvent: number
): CritiqueIssue[] {
  const issues: CritiqueIssue[] = [];

  const hasFood = items.some(
    (item) =>
      item.category === "food" || /food|catering|meal|beverage|water|refreshment/i.test(item.task)
  );
  if (!hasFood) {
    issues.push({
      severity: "high",
      area: "checklist",
      problem: `Checklist is missing food and beverage preparation for ${guests} guests.`,
      fix_instruction: `Add a food/catering checklist item scaled for ${guests} guests (including dietary buffers).`,
      source: "validator",
    });
  }

  const hasSeating = items.some(
    (item) => item.category === "seating" || /seat|chair|table|capacity|layout/i.test(item.task)
  );
  if (!hasSeating) {
    issues.push({
      severity: "high",
      area: "checklist",
      problem: `Checklist is missing seating and capacity planning for ${guests} guests.`,
      fix_instruction: `Add a seating/table arrangement item explicitly sized for ${guests} guests.`,
      source: "validator",
    });
  }

  const hasVenueOrLogistics = items.some(
    (item) => item.category === "venue" || item.category === "logistics"
  );
  if (!hasVenueOrLogistics) {
    issues.push({
      severity: "medium",
      area: "checklist",
      problem: "Checklist lacks venue or core logistics verification.",
      fix_instruction: "Add at least one venue/logistics readiness item (power, access, signage).",
      source: "validator",
    });
  }

  if (guests >= 50) {
    const hasSafety = items.some(
      (item) =>
        item.category === "safety" ||
        /safety|first aid|security|exit|crowd|emergency/i.test(item.task)
    );
    if (!hasSafety) {
      issues.push({
        severity: "high",
        area: "checklist",
        problem: `Event has ${guests} guests (>= 50) but no safety, first-aid, or crowd-egress checklist item.`,
        fix_instruction: `Add a safety/crowd-management item appropriate for ${guests} attendees.`,
        source: "validator",
      });
    }
  }

  if (guests >= 5) {
    const scaledCount = items.filter((item) => {
      const combined = `${item.task} ${item.quantityHint}`;
      return /\d+|guest|pax|portion|seat|chair|badge|head/i.test(combined);
    }).length;

    if (scaledCount < 2) {
      issues.push({
        severity: "medium",
        area: "checklist",
        problem: `Checklist quantities are not scaled to the ${guests}-guest headcount.`,
        fix_instruction: `Update quantityHint on food, seating, and guest-facing items to reflect ${guests} guests.`,
        source: "validator",
      });
    }
  }

  const pastDeadlines = items.filter((item) => item.dueDaysBefore > daysUntilEvent);
  if (pastDeadlines.length > 0) {
    const examples = pastDeadlines
      .slice(0, 3)
      .map((item) => `"${item.task.slice(0, 60)}" (${item.dueDaysBefore} days before)`)
      .join(", ");
    issues.push({
      severity: "medium",
      area: "checklist",
      problem:
        `${pastDeadlines.length} checklist deadline(s) are already in the past: the event is ${daysUntilEvent} day(s) away, e.g. ${examples}.`.slice(
          0,
          300
        ),
      fix_instruction: `Set dueDaysBefore <= ${daysUntilEvent} for every task; tasks that normally need more lead time get dueDaysBefore = ${daysUntilEvent} and priority "essential".`,
      source: "validator",
    });
  }

  return issues;
}
