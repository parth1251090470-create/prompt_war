import type { BudgetOutput, ChecklistItem, CritiqueIssue } from "@/lib/schemas/event";

interface RequirementRule {
  label: string;
  /** Conservative phrases in the brief's requirements that activate this check. */
  triggers: string[];
  /** Synonyms in the checklist or budget that satisfy the requirement. */
  evidence: string[];
}

/**
 * Documented keyword + synonym map for common special requirements.
 * Kept conservative to avoid false positives on free-form or non-English briefs.
 */
export const REQUIREMENT_SYNONYM_MAP: RequirementRule[] = [
  {
    label: "vegetarian / vegan dietary options",
    triggers: ["vegan", "vegetarian", "plant-based", "plant based"],
    evidence: ["vegan", "vegetarian", "plant-based", "plant based", "dietary"],
  },
  {
    label: "wheelchair / step-free accessibility",
    triggers: ["wheelchair", "step-free", "step free", "accessibility"],
    evidence: ["wheelchair", "accessible", "accessibility", "ramp", "step-free", "step free"],
  },
  {
    label: "alcohol-free beverage plan",
    triggers: ["no alcohol", "alcohol-free", "alcohol free", "non-alcoholic"],
    evidence: [
      "no alcohol",
      "alcohol-free",
      "alcohol free",
      "mocktail",
      "non-alcoholic",
      "zero-proof",
    ],
  },
  {
    label: "kids' corner / child-friendly area",
    triggers: ["kids", "children", "child-friendly"],
    evidence: ["kids", "child", "children", "family", "play"],
  },
  {
    label: "rain / weather backup",
    triggers: ["rain backup", "weather backup", "rain plan"],
    evidence: ["rain", "weather", "tent", "marquee", "indoor", "backup", "canopy"],
  },
  {
    label: "live music / performance setup",
    triggers: ["live music", "live band"],
    evidence: ["live music", "band", "acoustic", "dj", "sound", "stage"],
  },
];

/**
 * Deterministic guardrail checking that recognized special requirements in the brief
 * appear in either the checklist or the budget rationale/categories.
 * Returns [] when requirements are empty or unrecognized (no false positives).
 */
export function validateRequirements(
  requirements: string | undefined,
  checklist: ChecklistItem[],
  budget: BudgetOutput
): CritiqueIssue[] {
  const normalizedReq = (requirements ?? "").trim().toLowerCase();
  if (!normalizedReq) return [];

  const corpus = [
    ...checklist.map((item) => `${item.task} ${item.quantityHint} ${item.category}`),
    ...budget.items.map((line) => `${line.category} ${line.rationale}`),
    budget.contingencyNote,
  ]
    .join(" ")
    .toLowerCase();

  const issues: CritiqueIssue[] = [];

  for (const rule of REQUIREMENT_SYNONYM_MAP) {
    const isRequested = rule.triggers.some((trigger) => normalizedReq.includes(trigger));
    if (!isRequested) continue;

    const isCovered = rule.evidence.some((term) => corpus.includes(term));
    if (!isCovered) {
      issues.push({
        severity: "medium",
        area: "checklist",
        problem: `Special requirement "${rule.label}" from the brief is not reflected in the checklist or budget.`,
        fix_instruction: `Add a checklist item (and budget note if applicable) explicitly addressing ${rule.label}.`,
        source: "validator",
      });
    }
  }

  return issues;
}
