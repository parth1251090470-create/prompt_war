import { describe, expect, it } from "vitest";
import { validateBudget } from "@/lib/validators/budget";
import { validateSchedule } from "@/lib/validators/schedule";
import { validateChecklist } from "@/lib/validators/checklist";
import {
  CritiqueIssueSchema,
  type BudgetOutput,
  type ChecklistItem,
  type ScheduleSlot,
} from "@/lib/schemas/event";

describe("validateBudget", () => {
  it("passes when budget is balanced with >= 5% contingency", () => {
    const budget: BudgetOutput = {
      items: [
        { category: "Venue Rental", amount: 40000, percentage: 40, rationale: "Hall booking" },
        { category: "Catering & Beverages", amount: 35000, percentage: 35, rationale: "Dinner" },
        { category: "AV & Decor", amount: 15000, percentage: 15, rationale: "Sound and lighting" },
        { category: "Contingency Reserve", amount: 10000, percentage: 10, rationale: "10% buffer" },
      ],
      contingencyNote: "10% held in reserve.",
    };
    expect(validateBudget(budget, 100000, "INR")).toHaveLength(0);
  });

  it("flags exact overspend when lines exceed total budget", () => {
    const budget: BudgetOutput = {
      items: [
        { category: "Venue", amount: 60000, percentage: 60, rationale: "Space" },
        { category: "Catering", amount: 50000, percentage: 50, rationale: "Food" },
        { category: "Contingency", amount: 10000, percentage: 10, rationale: "Buffer" },
      ],
      contingencyNote: "Buffer",
    };
    const issues = validateBudget(budget, 100000, "INR");
    expect(issues.some((i) => i.severity === "high" && i.problem.includes("20,000"))).toBe(true);
    // One overspend is one issue (no duplicate per-guest restatement of the same ratio)
    expect(issues.filter((i) => i.severity === "high")).toHaveLength(1);
  });

  it("flags allocations below 80%, matching the Workhorse prompt", () => {
    const budget: BudgetOutput = {
      items: [
        { category: "Venue", amount: 50000, percentage: 50, rationale: "Space" },
        { category: "Catering", amount: 20000, percentage: 20, rationale: "Food" },
        { category: "Contingency", amount: 5000, percentage: 5, rationale: "Buffer" },
      ],
      contingencyNote: "Buffer",
    };
    const issues = validateBudget(budget, 100000, "INR");
    expect(issues.some((i) => i.problem.includes("75%"))).toBe(true);
    expect(issues.some((i) => i.fix_instruction.includes("at least 80%"))).toBe(true);
  });

  it("flags underuse when less than 70% is allocated", () => {
    const budget: BudgetOutput = {
      items: [
        { category: "Venue", amount: 30000, percentage: 30, rationale: "Space" },
        { category: "Contingency", amount: 10000, percentage: 10, rationale: "Buffer" },
      ],
      contingencyNote: "Buffer",
    };
    const issues = validateBudget(budget, 100000, "USD");
    expect(issues.some((i) => i.problem.includes("40%"))).toBe(true);
  });

  it("flags missing contingency reserve", () => {
    const budget: BudgetOutput = {
      items: [
        { category: "Venue", amount: 50000, percentage: 50, rationale: "Space" },
        { category: "Catering", amount: 45000, percentage: 45, rationale: "Food" },
      ],
      contingencyNote: "None",
    };
    const issues = validateBudget(budget, 100000, "INR");
    expect(issues.some((i) => i.problem.toLowerCase().includes("contingency"))).toBe(true);
  });
});

describe("validateSchedule", () => {
  it("allows valid schedules that cross midnight", () => {
    const slots: ScheduleSlot[] = [
      {
        startTime: "20:00",
        endTime: "22:00",
        title: "Dinner Service",
        owner: "Catering",
        notes: "Main course",
      },
      {
        startTime: "22:00",
        endTime: "23:45",
        title: "Live Set",
        owner: "AV",
        notes: "Stage performance",
      },
      {
        startTime: "23:45",
        endTime: "01:30",
        title: "Afterparty & Toast",
        owner: "Host",
        notes: "Midnight toast",
      },
    ];
    expect(validateSchedule(slots)).toHaveLength(0);
  });

  it("detects overlapping schedule slots", () => {
    const slots: ScheduleSlot[] = [
      {
        startTime: "18:00",
        endTime: "19:30",
        title: "Registration",
        owner: "Desk",
        notes: "Check-in",
      },
      {
        startTime: "19:00",
        endTime: "20:30",
        title: "Keynote",
        owner: "MC",
        notes: "Opening remarks",
      },
    ];
    const issues = validateSchedule(slots);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.area).toBe("schedule");
    expect(issues[0]?.problem).toContain("overlaps");
  });

  it("flags every slot a long background slot covers, not only its neighbour", () => {
    const slot = (startTime: string, endTime: string, title: string): ScheduleSlot => ({
      startTime,
      endTime,
      title,
      owner: "Team",
      notes: "",
    });
    const issues = validateSchedule([
      slot("15:00", "17:00", "AV Rehearsal"),
      slot("15:45", "22:00", "Livestream"),
      slot("17:00", "17:30", "Walk-through"),
      slot("17:30", "18:00", "Guest Arrival"),
      slot("18:00", "19:00", "Keynote"),
    ]);
    // Livestream overlaps the rehearsal and all three later slots.
    expect(issues).toHaveLength(4);
    expect(issues.every((i) => i.problem.includes("Livestream"))).toBe(true);
    expect(issues[0]?.fix_instruction).toContain("runs all along");
    expect(issues[0]?.fix_instruction).toContain('"Livestream"');
  });

  it("keeps issue text within the plan schema limits even for 120-character titles", () => {
    const long = (c: string) => c.repeat(120);
    const issues = validateSchedule([
      { startTime: "15:00", endTime: "17:00", title: long("A"), owner: "Team", notes: "" },
      { startTime: "15:45", endTime: "22:00", title: long("B"), owner: "Team", notes: "" },
      { startTime: "16:00", endTime: "16:00", title: long("C"), owner: "Team", notes: "" },
    ]);
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) {
      expect(() => CritiqueIssueSchema.parse(issue)).not.toThrow();
    }
  });
});

describe("validateChecklist", () => {
  it("flags missing safety item for >= 50 guests and missing food/seating", () => {
    const items: ChecklistItem[] = [
      {
        id: "c1",
        category: "venue",
        task: "Confirm AV mic check",
        quantityHint: "2 mics",
        dueDaysBefore: 1,
        priority: "essential",
      },
      {
        id: "c2",
        category: "logistics",
        task: "Print signage",
        quantityHint: "4 boards",
        dueDaysBefore: 2,
        priority: "recommended",
      },
    ];
    const issues = validateChecklist(items, 120, 30);
    expect(issues.some((i) => i.problem.includes("food"))).toBe(true);
    expect(issues.some((i) => i.problem.includes("seating"))).toBe(true);
    expect(issues.some((i) => i.problem.includes("safety"))).toBe(true);
  });
});

describe("validateChecklist deadlines", () => {
  const base: ChecklistItem[] = [
    {
      id: "f",
      category: "food",
      task: "Book caterer for 40 guests",
      quantityHint: "44 portions",
      dueDaysBefore: 14,
      priority: "essential",
    },
    {
      id: "s",
      category: "seating",
      task: "Seating chart for 40 guests",
      quantityHint: "40 chairs",
      dueDaysBefore: 3,
      priority: "essential",
    },
    {
      id: "v",
      category: "venue",
      task: "Venue walkthrough",
      quantityHint: "1 visit",
      dueDaysBefore: 2,
      priority: "essential",
    },
  ];

  it("flags deadlines that are already in the past", () => {
    const issues = validateChecklist(base, 40, 5);
    const deadline = issues.find((i) => i.problem.includes("already in the past"));
    expect(deadline?.problem).toContain("Book caterer");
    expect(deadline?.fix_instruction).toContain("dueDaysBefore <= 5");
  });

  it("accepts deadlines that are all still reachable", () => {
    const issues = validateChecklist(base, 40, 14);
    expect(issues.some((i) => i.problem.includes("already in the past"))).toBe(false);
  });
});
