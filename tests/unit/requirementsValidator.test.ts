import { describe, expect, it } from "vitest";
import { validateRequirements } from "@/lib/validators/requirements";
import type { BudgetOutput, ChecklistItem } from "@/lib/schemas/event";

const baseBudget: BudgetOutput = {
  items: [
    { category: "Venue", amount: 50000, percentage: 50, rationale: "Main hall" },
    { category: "Catering", amount: 40000, percentage: 40, rationale: "Dinner buffet" },
    { category: "Contingency", amount: 10000, percentage: 10, rationale: "10% reserve" },
  ],
  contingencyNote: "10% reserve.",
};

const baseChecklist: ChecklistItem[] = [
  {
    id: "c1",
    category: "food",
    task: "Confirm catering buffet",
    quantityHint: "100 portions",
    dueDaysBefore: 7,
    priority: "essential",
  },
];

describe("validateRequirements", () => {
  it("returns no issues when requirements are empty or whitespace", () => {
    expect(validateRequirements("", baseChecklist, baseBudget)).toEqual([]);
    expect(validateRequirements("   ", baseChecklist, baseBudget)).toEqual([]);
    expect(validateRequirements(undefined, baseChecklist, baseBudget)).toEqual([]);
  });

  it("passes when requested requirements are reflected in checklist or budget", () => {
    const checklist: ChecklistItem[] = [
      ...baseChecklist,
      {
        id: "c2",
        category: "guest_exp",
        task: "Confirm vegan menu and step-free ramp access",
        quantityHint: "All guests",
        dueDaysBefore: 5,
        priority: "essential",
      },
    ];
    const budget: BudgetOutput = {
      ...baseBudget,
      items: [
        ...baseBudget.items,
        { category: "Beverages", amount: 5000, percentage: 5, rationale: "Mocktail bar" },
      ],
    };

    expect(
      validateRequirements("VEGAN options, WheelChair access, No Alcohol", checklist, budget)
    ).toEqual([]);
  });

  it("flags unmet requirements with clear fix instructions", () => {
    const issues = validateRequirements("Vegan menu, Rain backup", baseChecklist, baseBudget);
    expect(issues).toHaveLength(2);
    expect(issues[0]?.area).toBe("checklist");
    expect(issues[0]?.source).toBe("validator");
    expect(issues[0]?.fix_instruction).toContain("vegetarian / vegan");
    expect(issues[1]?.fix_instruction).toContain("rain / weather backup");
  });

  it("handles mixed-case and non-English text conservatively without crashing", () => {
    expect(
      validateRequirements("शाकाहारी भोजन और व्हीलचेयर व्यवस्था", baseChecklist, baseBudget)
    ).toEqual([]);
    expect(validateRequirements("音楽とビーガン対応", baseChecklist, baseBudget)).toEqual([]);
  });
});
