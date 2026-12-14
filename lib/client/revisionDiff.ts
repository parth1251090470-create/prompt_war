import type { CritiqueArea, CritiqueIssue, RevisionRecord } from "@/lib/schemas/event";

const AREA_ORDER: CritiqueArea[] = ["schedule", "budget", "checklist"];

const AREA_LABELS: Record<CritiqueArea, string> = {
  schedule: "Schedule",
  budget: "Budget",
  checklist: "Checklist",
};

/** Compact Before -> After diff summary for one flagged section in a revision round. */
export interface AreaDiffSummary {
  area: CritiqueArea;
  areaLabel: string;
  beforeSummary: string;
  afterSummary: string;
  resolved: boolean;
  issues: CritiqueIssue[];
}

function summarizeBefore(issues: CritiqueIssue[]): string {
  const first = issues[0];
  if (!first) return "";
  if (issues.length === 1) return first.problem;
  return `${issues.length} issues: ${first.problem}`;
}

function summarizeAfter(
  issues: CritiqueIssue[],
  openInArea: CritiqueIssue[],
  isFinalRevision: boolean
): { text: string; resolved: boolean } {
  const firstOpen = openInArea[0];
  if (isFinalRevision && firstOpen) {
    return {
      text: `Still open: ${firstOpen.fix_instruction}`,
      resolved: false,
    };
  }
  const first = issues[0];
  if (!first) return { text: "Verified.", resolved: true };
  if (issues.length === 1) {
    return { text: first.fix_instruction, resolved: true };
  }
  return {
    text: `${issues.length} fixes applied: ${first.fix_instruction}`,
    resolved: true,
  };
}

/**
 * Groups a revision round's flagged issues into per-section Before -> After summaries.
 * Pure function built strictly from existing revision and unresolved-issue data.
 */
export function buildRevisionAreaDiffs(
  revision: RevisionRecord,
  unresolvedIssues: CritiqueIssue[],
  isFinalRevision: boolean
): AreaDiffSummary[] {
  const diffs: AreaDiffSummary[] = [];

  for (const area of AREA_ORDER) {
    const areaIssues = revision.issues.filter((issue) => issue.area === area);
    if (areaIssues.length === 0) continue;

    const openInArea = unresolvedIssues.filter((issue) => issue.area === area);
    const after = summarizeAfter(areaIssues, openInArea, isFinalRevision);

    diffs.push({
      area,
      areaLabel: AREA_LABELS[area],
      beforeSummary: summarizeBefore(areaIssues),
      afterSummary: after.text,
      resolved: after.resolved,
      issues: areaIssues,
    });
  }

  return diffs;
}
