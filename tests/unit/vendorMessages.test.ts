import { describe, expect, it } from "vitest";
import { buildVendorMessages } from "@/lib/client/vendorMessages";
import { makePlan } from "@/tests/fixtures/plan";

describe("buildVendorMessages", () => {
  it("builds Caterer, Venue, and Decorator & AV drafts from brief and budget lines", () => {
    const plan = makePlan({
      input: {
        eventType: "Product Launch",
        date: "2099-08-20",
        budget: 200000,
        currency: "INR",
        guests: 120,
        startTime: "18:00",
        location: "Pune",
        requirements: "Vegan menu",
      },
    });

    const templates = buildVendorMessages(plan);
    expect(templates.map((t) => t.id)).toEqual(["caterer", "venue", "decorator_av"]);

    for (const tpl of templates) {
      expect(tpl.message).toContain("Product Launch");
      expect(tpl.message).toContain("2099-08-20");
      expect(tpl.message).toContain("120 guests");
      expect(tpl.message).toContain("Pune");
      expect(tpl.message).toContain("Vegan menu");
      expect(tpl.whatsappUrl.startsWith("https://wa.me/?text=")).toBe(true);
      expect(decodeURIComponent(tpl.whatsappUrl.replace("https://wa.me/?text=", ""))).toBe(
        tpl.message
      );
    }

    const cateringAmount = (plan.budget.items[1]?.amount ?? 0).toLocaleString();
    const venueAmount = (plan.budget.items[0]?.amount ?? 0).toLocaleString();
    expect(templates[0]?.message).toContain(`INR ${cateringAmount}`);
    expect(templates[1]?.message).toContain(`INR ${venueAmount}`);
  });

  it("falls back to total budget without inventing prices when a category line is missing", () => {
    const plan = makePlan({
      budget: {
        items: [
          { category: "Venue Rental", amount: 80000, percentage: 40, rationale: "Hall" },
          { category: "Contingency", amount: 20000, percentage: 10, rationale: "Reserve" },
        ],
        contingencyNote: "10%",
      },
    });
    const templates = buildVendorMessages(plan);
    const caterer = templates.find((t) => t.id === "caterer");
    const expectedTotal = plan.input.budget.toLocaleString();
    expect(caterer?.budgetLabel).toContain("total event budget");
    expect(caterer?.message).toContain(`within our INR ${expectedTotal} total event budget`);
  });
});
