import {
  EVENT_INPUT_LIMITS,
  EventInputSchema,
  getTodayDateString,
  isValidCalendarDate,
  type EventInput,
} from "@/lib/schemas/event";

/** Days ahead the form suggests as the event date: enough time to prepare. */
export const DEFAULT_LEAD_DAYS = 21;

export type EventFormField = keyof EventInput;
export type FieldErrors = Partial<Record<EventFormField, string>>;

/** The raw strings the form holds before they are validated. */
export interface EventFormValues {
  eventType: string;
  date: string;
  budget: string;
  currency: EventInput["currency"];
  guests: string;
  startTime: string;
  location: string;
  requirements: string;
}

export type EventFormResult = { ok: true; input: EventInput } | { ok: false; errors: FieldErrors };

/** The default event date, DEFAULT_LEAD_DAYS from `now` in the visitor's calendar. */
export function defaultEventDate(now: Date = new Date()): string {
  const date = new Date(now);
  date.setDate(date.getDate() + DEFAULT_LEAD_DAYS);
  return getTodayDateString(date);
}

/**
 * Validates the form with the shared schema. The schema only rejects dates that are past
 * in every time zone (the server cannot know the visitor's); here, in the browser, the
 * visitor's own calendar decides.
 */
export function validateEventForm(
  values: EventFormValues,
  today: string = getTodayDateString()
): EventFormResult {
  const parsed = EventInputSchema.safeParse({
    ...values,
    budget: Number(values.budget),
    guests: Number(values.guests),
  });
  const localDateError =
    isValidCalendarDate(values.date) && values.date < today
      ? "Event date cannot be in the past."
      : undefined;

  if (parsed.success && !localDateError) return { ok: true, input: parsed.data };

  const fieldErrors = parsed.success ? {} : parsed.error.flatten().fieldErrors;
  const errors: FieldErrors = {};
  for (const [field, messages] of Object.entries(fieldErrors)) {
    if (messages?.[0]) errors[field as EventFormField] = messages[0];
  }
  if (!errors.date && localDateError) errors.date = localDateError;
  return { ok: false, errors };
}

/** The hint under the date field: how long there is to prepare. */
export function preparationHint(daysAway: number | null): string {
  if (daysAway === null) return "Pick the event day.";
  if (daysAway < 0) return "This date has passed.";
  if (daysAway === 0) return "That's today — deadlines will be tight.";
  return `${daysAway} day${daysAway === 1 ? "" : "s"} to prepare`;
}

/** Budget per guest, rounded, or null while either number is not usable yet. */
export function budgetPerGuest(budget: string, guests: string): number | null {
  const total = Number(budget);
  const count = Number(guests);
  return total > 0 && count >= 1 ? Math.round(total / count) : null;
}

/**
 * Appends a suggested requirement to the free-text field, unless it is already there,
 * keeping the result within the schema's length limit.
 */
export function appendRequirement(current: string, addition: string): string {
  if (current.toLowerCase().includes(addition.toLowerCase())) return current;
  const trimmed = current.trim().replace(/,$/, "");
  const next = trimmed ? `${trimmed}, ${addition}` : addition;
  return next.slice(0, EVENT_INPUT_LIMITS.requirementsMax);
}
