import { describe, expect, it } from "vitest";
import { getEarliestTimeZoneTodayDateString, getTodayDateString } from "@/lib/dates";
import { EventInputSchema } from "@/lib/schemas/event";

describe("EventInputSchema", () => {
  const futureDate = "2099-12-31";

  it("accepts a valid event input and defaults currency to INR", () => {
    const parsed = EventInputSchema.parse({
      eventType: "Product Launch",
      date: futureDate,
      budget: 250000,
      guests: 120,
    });
    expect(parsed.currency).toBe("INR");
    expect(parsed.guests).toBe(120);
  });

  it("rejects dates in the past", () => {
    const result = EventInputSchema.safeParse({
      eventType: "Wedding Reception",
      date: "2020-01-01",
      budget: 50000,
      currency: "USD",
      guests: 80,
    });
    expect(result.success).toBe(false);
  });

  it("accepts today's date", () => {
    const result = EventInputSchema.safeParse({
      eventType: "Corporate Offsite",
      date: getTodayDateString(),
      budget: 50000,
      currency: "INR",
      guests: 25,
    });
    expect(result.success).toBe(true);
  });

  it("uses the UTC-12 calendar day as the server-side earliest allowed date", () => {
    // 2026-12-10 05:00 UTC is still 2026-12-09 in UTC-12
    expect(getEarliestTimeZoneTodayDateString(new Date("2026-12-10T05:00:00Z"))).toBe("2026-12-09");
    expect(getEarliestTimeZoneTodayDateString(new Date("2026-12-10T13:00:00Z"))).toBe("2026-12-10");
  });

  it("rejects guest counts outside 1..10000", () => {
    const zero = EventInputSchema.safeParse({
      eventType: "Dinner",
      date: futureDate,
      budget: 10000,
      guests: 0,
    });
    const over = EventInputSchema.safeParse({
      eventType: "Festival",
      date: futureDate,
      budget: 100000,
      guests: 10001,
    });
    expect(zero.success).toBe(false);
    expect(over.success).toBe(false);
  });

  it("rejects invalid calendar dates like Feb 30", () => {
    const result = EventInputSchema.safeParse({
      eventType: "Gala",
      date: "2099-02-30",
      budget: 100000,
      guests: 50,
    });
    expect(result.success).toBe(false);
  });
});
