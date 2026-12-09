import type { ChecklistItem, CritiqueArea, CritiqueIssue } from "@/lib/schemas/event";
import { MAX_REVISIONS } from "@/lib/agents/graphState";

/**
 * Guarantees unique checklist ids, since an LLM may repeat them; duplicates would make
 * React keys collide and tick several items at once.
 */
export function ensureUniqueChecklistIds(items: ChecklistItem[]): ChecklistItem[] {
  const seen = new Set<string>();
  return items.map((item, idx) => {
    let id = item.id;
    let suffix = idx + 1;
    while (seen.has(id)) {
      id = `${item.id}-${suffix}`;
      suffix += 1;
    }
    seen.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

/** Merges code-guardrail issues with the LLM's, dropping LLM repeats of the same problem. */
export function mergeCritiqueIssues(
  validatorIssues: CritiqueIssue[],
  llmIssues: Omit<CritiqueIssue, "source">[]
): CritiqueIssue[] {
  const merged = [...validatorIssues];
  for (const issue of llmIssues) {
    const duplicate = merged.some(
      (existing) => existing.area === issue.area && existing.problem === issue.problem
    );
    if (!duplicate) merged.push({ ...issue, source: "devils_advocate" });
  }
  return merged;
}

/** The status line Devil's Advocate shows once its review is done. */
export function critiqueStatus(
  approved: boolean,
  sendBack: boolean,
  issues: CritiqueIssue[],
  areas: CritiqueArea[],
  nextRevision: number
): string {
  if (approved) return "Plan approved — all guardrails satisfied.";
  if (sendBack) {
    return `Flagged ${issues.length} issue(s); sending ${areas.join(", ")} back to Workhorse for Revision ${nextRevision}.`;
  }
  if (issues.length > 0) {
    return `Revision limit (${MAX_REVISIONS}) reached with ${issues.length} unresolved issue(s); plan needs human review.`;
  }
  return "Not approved, but no actionable issues were listed; plan needs human review.";
}
