import type { BudgetOutput, CritiqueIssue } from "@/lib/schemas/event";

const CONTINGENCY_REGEX = /contingenc|buffer|reserve|emergency/i;
const MIN_UTILIZATION_RATIO = 0.8;

/**
 * Deterministic guardrail for budget allocation.
 * Checks:
 * 1. Total allocated <= totalBudget (flags exact overspend)
 * 2. Underuse check (flags if < 80% of budget is allocated, matching the Workhorse prompt)
 * 3. Contingency/buffer check (must include a reserve line >= 5% of totalBudget)
 * 4. Skew check (no single non-core category may take > 65% of the budget)
 *
 * Per-guest spend is not checked separately: allocated/guests vs budget/guests is the
 * same ratio as check 1 and only duplicated the overspend issue.
 */
export function validateBudget(
  budgetOutput: BudgetOutput,
  totalBudget: number,
  currency: string
): CritiqueIssue[] {
  const issues: CritiqueIssue[] = [];
  const totalAllocated = budgetOutput.items.reduce((sum, item) => sum + item.amount, 0);
  const roundedAllocated = Math.round(totalAllocated * 100) / 100;

  if (roundedAllocated > totalBudget) {
    const overspend = Math.round((roundedAllocated - totalBudget) * 100) / 100;
    issues.push({
      severity: "high",
      area: "budget",
      problem: `Budget lines sum to ${currency} ${roundedAllocated.toLocaleString()}, exceeding the total budget of ${currency} ${totalBudget.toLocaleString()} by ${currency} ${overspend.toLocaleString()}.`,
      fix_instruction: `Reduce discretionary budget lines by exactly ${currency} ${overspend.toLocaleString()} so total allocated <= ${currency} ${totalBudget.toLocaleString()}.`,
      source: "validator",
    });
  }

  const utilizationRatio = totalBudget > 0 ? roundedAllocated / totalBudget : 0;
  if (utilizationRatio < MIN_UTILIZATION_RATIO) {
    const unallocated = Math.round((totalBudget - roundedAllocated) * 100) / 100;
    issues.push({
      severity: "medium",
      area: "budget",
      problem: `Only ${Math.round(utilizationRatio * 100)}% of the budget is allocated (${currency} ${unallocated.toLocaleString()} left idle).`,
      fix_instruction: `Allocate at least ${Math.round(MIN_UTILIZATION_RATIO * 100)}% of the total budget across event essentials and a clearly labelled contingency reserve.`,
      source: "validator",
    });
  }

  const contingencyAmount = budgetOutput.items
    .filter((item) => CONTINGENCY_REGEX.test(item.category))
    .reduce((sum, item) => sum + item.amount, 0);
  const contingencyRatio = totalBudget > 0 ? contingencyAmount / totalBudget : 0;

  if (contingencyRatio < 0.05) {
    const targetReserve = Math.round(totalBudget * 0.08);
    issues.push({
      severity: "medium",
      area: "budget",
      problem: `Contingency reserve is ${Math.round(contingencyRatio * 100)}% of total budget, below the 5% minimum safety buffer.`,
      fix_instruction: `Include a dedicated Contingency / Buffer line item of at least 5%–10% (~${currency} ${targetReserve.toLocaleString()}) while keeping total <= ${currency} ${totalBudget.toLocaleString()}.`,
      source: "validator",
    });
  }

  // Check if any single non-venue/non-catering category consumes > 65% of the total budget
  const skewedItem = budgetOutput.items.find((item) => {
    const itemRatio = totalBudget > 0 ? item.amount / totalBudget : 0;
    const isCoreHostCost = /venue|catering|food|beverage|hospitality/i.test(item.category);
    return !isCoreHostCost && itemRatio > 0.65;
  });

  if (skewedItem) {
    issues.push({
      severity: "medium",
      area: "budget",
      problem: `Category "${skewedItem.category}" consumes ${Math.round((skewedItem.amount / totalBudget) * 100)}% of the total budget, starving core hospitality.`,
      fix_instruction: `Cap "${skewedItem.category}" below 50% and rebalance toward venue, food/beverage, and contingency.`,
      source: "validator",
    });
  }

  return issues;
}
