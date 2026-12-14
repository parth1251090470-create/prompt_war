import type { BudgetLine, FinalPlan } from "@/lib/schemas/event";

export interface VendorMessageTemplate {
  id: "caterer" | "venue" | "decorator_av";
  role: string;
  budgetLabel: string;
  message: string;
  whatsappUrl: string;
}

function findBudgetLine(items: BudgetLine[], pattern: RegExp): BudgetLine | undefined {
  return items.find((item) => pattern.test(item.category));
}

function formatBudgetLine(line: BudgetLine | undefined, plan: FinalPlan): string {
  const { currency, budget } = plan.input;
  if (line) {
    return `${currency} ${line.amount.toLocaleString()} (${line.category})`;
  }
  return `within our ${currency} ${budget.toLocaleString()} total event budget`;
}

function buildMessage(
  greeting: string,
  plan: FinalPlan,
  budgetText: string,
  scope: string
): string {
  const { eventType, date, guests, startTime, location, requirements } = plan.input;
  const where = location ? ` in ${location}` : "";
  const reqNote = requirements ? ` Special requirements: ${requirements}.` : "";
  return `${greeting} We are planning a ${eventType} on ${date} (guests arrive ${startTime}${where}) for ${guests} guests. Our target budget for ${scope} is ${budgetText}.${reqNote} Could you share availability and a quote?`;
}

/**
 * Generates deterministic, ready-to-send inquiry drafts for Caterer, Venue, and
 * Decorator & AV using only facts from the brief and matched budget lines.
 * Never invents prices or vendor names.
 */
export function buildVendorMessages(plan: FinalPlan): VendorMessageTemplate[] {
  const items = plan.budget.items;
  const caterLine = findBudgetLine(items, /cater|food|beverage|dining/i);
  const venueLine = findBudgetLine(items, /venue|hall|space|rental/i);
  const avLine = findBudgetLine(items, /av|decor|staging|sound|lighting|styling/i);

  const specs: Array<{
    id: VendorMessageTemplate["id"];
    role: string;
    line: BudgetLine | undefined;
    greeting: string;
    scope: string;
  }> = [
    {
      id: "caterer",
      role: "Caterer",
      line: caterLine,
      greeting: "Hello,",
      scope: "catering and beverages",
    },
    {
      id: "venue",
      role: "Venue",
      line: venueLine,
      greeting: "Hello,",
      scope: "venue rental",
    },
    {
      id: "decorator_av",
      role: "Decorator & AV",
      line: avLine,
      greeting: "Hello,",
      scope: "decor, staging, and AV",
    },
  ];

  return specs.map((spec) => {
    const budgetLabel = formatBudgetLine(spec.line, plan);
    const message = buildMessage(spec.greeting, plan, budgetLabel, spec.scope);
    return {
      id: spec.id,
      role: spec.role,
      budgetLabel,
      message,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(message)}`,
    };
  });
}
