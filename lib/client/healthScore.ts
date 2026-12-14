import { getDaysUntilEvent, getTodayDateString } from "@/lib/dates";
import type { CritiqueIssue, FinalPlan } from "@/lib/schemas/event";
import { validateBudget } from "@/lib/validators/budget";
import { validateChecklist } from "@/lib/validators/checklist";
import { validateRequirements } from "@/lib/validators/requirements";
import { validateSchedule } from "@/lib/validators/schedule";

export interface PlanHealthResult {
  score: number;
  label: "Excellent" | "Good" | "Needs attention";
  summary: string;
}

function healthLabel(score: number): PlanHealthResult["label"] {
  if (score >= 95) return "Excellent";
  if (score >= 80) return "Good";
  return "Needs attention";
}

function penaltyFor(issue: Pick<CritiqueIssue, "severity">): number {
  return issue.severity === "high" ? 18 : 10;
}

/**
 * Computes a deterministic 0–100 plan health score from the four code guardrails
 * (schedule, budget, checklist, requirements) plus the final approval state.
 *
 * Formula:
 * - Start at 100.
 * - Subtract 18 per high-severity and 10 per medium/low-severity validator failure.
 * - Subtract 12 per high-severity and 7 per medium/low-severity extra unresolved issue.
 * - Clamp to [0, 100].
 * - If `plan.approved` is false or `unresolvedIssues` is non-empty, cap at 79 so a
 *   needs-review plan never shows a passing/perfect score.
 */
export function computePlanHealthScore(plan: FinalPlan, now: Date = new Date()): PlanHealthResult {
  const daysLeft = getDaysUntilEvent(plan.input.date, getTodayDateString(now));
  const validatorIssues: CritiqueIssue[] = [
    ...validateSchedule(plan.schedule),
    ...validateBudget(plan.budget, plan.input.budget, plan.input.currency),
    ...validateChecklist(plan.checklist, plan.input.guests, daysLeft),
    ...validateRequirements(plan.input.requirements, plan.checklist, plan.budget),
  ];

  let score = 100;
  for (const issue of validatorIssues) {
    score -= penaltyFor(issue);
  }

  for (const open of plan.unresolvedIssues) {
    const alreadyCounted = validatorIssues.some(
      (v) => v.area === open.area && v.problem === open.problem
    );
    if (!alreadyCounted) {
      score -= open.severity === "high" ? 12 : 7;
    }
  }

  score = Math.max(0, Math.min(100, score));

  const needsReview = !plan.approved || plan.unresolvedIssues.length > 0;
  if (needsReview) {
    score = Math.min(79, score);
  }

  const label = healthLabel(score);

  const summary = needsReview
    ? `${score}/100 (${label}) — ${Math.max(1, plan.unresolvedIssues.length)} open issue(s) need review`
    : `${score}/100 (${label}) — All guardrails passed`;

  return { score, label, summary };
}
