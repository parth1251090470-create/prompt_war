import { z } from "zod";
import { getEarliestTimeZoneTodayDateString, isValidCalendarDate } from "@/lib/dates";

/** Currencies the brief form offers. */
export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"] as const;
/** One of the supported currency codes. */
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

/** Event types offered as one-tap chips on the brief form. */
export const PRESET_EVENT_TYPES = [
  "Wedding Reception",
  "Tech Conference",
  "Product Launch",
  "Birthday Soiree",
  "Corporate Offsite",
  "Art Exhibition",
] as const;

/** Symbol shown before an amount in each currency. */
export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SGD: "S$",
};

/** A 24-hour "HH:MM" time. */
export const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** When guests arrive if the brief does not say. */
export const DEFAULT_START_TIME = "18:00";

/** Bounds of an event brief, shared by the schema, the refine routing and the form. */
export const EVENT_INPUT_LIMITS = {
  eventTypeMin: 2,
  eventTypeMax: 80,
  budgetMin: 100,
  budgetMax: 1_000_000_000,
  guestsMin: 1,
  guestsMax: 10_000,
  locationMax: 80,
  requirementsMax: 300,
} as const;

const L = EVENT_INPUT_LIMITS;

/** The event brief: validated in the browser, again on the server, and given to the agents. */
export const EventInputSchema = z.object({
  eventType: z
    .string()
    .trim()
    .min(L.eventTypeMin, `Event type must be at least ${L.eventTypeMin} characters.`)
    .max(L.eventTypeMax, `Event type must be ${L.eventTypeMax} characters or fewer.`),
  date: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Enter a valid calendar date (YYYY-MM-DD).")
    .refine(
      (val) => val >= getEarliestTimeZoneTodayDateString(),
      "Event date cannot be in the past."
    ),
  budget: z.coerce
    .number()
    .finite("Budget must be a valid number.")
    .min(L.budgetMin, `Budget must be at least ${L.budgetMin}.`)
    .max(L.budgetMax, "Budget exceeds maximum allowed limit."),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  guests: z.coerce
    .number()
    .int("Guest count must be a whole number.")
    .min(L.guestsMin, "At least 1 guest is required.")
    .max(L.guestsMax, `Guest count cannot exceed ${L.guestsMax.toLocaleString("en-US")}.`),
  /** When guests are expected (local time at the venue). Setup may start earlier. */
  startTime: z
    .string()
    .trim()
    .regex(TIME_24H_REGEX, "Start time must be HH:MM (24-hour).")
    .default(DEFAULT_START_TIME),
  /** City or venue; optional, used for realistic costs and logistics. */
  location: z
    .string()
    .trim()
    .max(L.locationMax, `Location must be ${L.locationMax} characters or fewer.`)
    .default(""),
  /** Dietary, accessibility, theme or other must-haves; optional. */
  requirements: z
    .string()
    .trim()
    .max(
      L.requirementsMax,
      `Special requirements must be ${L.requirementsMax} characters or fewer.`
    )
    .default(""),
});

/** A validated event brief. */
export type EventInput = z.infer<typeof EventInputSchema>;
