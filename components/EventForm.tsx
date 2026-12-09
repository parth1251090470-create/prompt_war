"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import {
  CURRENCY_SYMBOLS,
  DEFAULT_START_TIME,
  EVENT_INPUT_LIMITS,
  getTodayDateString,
  isValidCalendarDate,
  PRESET_EVENT_TYPES,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type EventInput,
} from "@/lib/schemas/event";
import { daysBetween } from "@/lib/dates";
import {
  appendRequirement,
  budgetPerGuest,
  defaultEventDate,
  preparationHint,
  validateEventForm,
  type EventFormValues,
  type FieldErrors,
} from "@/lib/client/eventForm";
import FormField from "@/components/FormField";
import MagneticButton from "@/components/MagneticButton";

interface EventFormProps {
  onSubmit: (input: EventInput) => void;
  isSubmitting: boolean;
}

const CUSTOM_EVENT_TYPE = "Custom";

const REQUIREMENT_SUGGESTIONS = [
  "Vegetarian options",
  "Wheelchair access",
  "No alcohol",
  "Kids' corner",
  "Rain backup",
  "Live music",
];

const LIMITS = EVENT_INPUT_LIMITS;

function FormStep({
  index,
  title,
  description,
  className = "",
  children,
}: {
  index: number;
  title: string;
  description: string;
  className?: string;
  children: ReactNode;
}) {
  const headingId = `form-step-${index}`;
  return (
    <fieldset aria-labelledby={headingId} className={`p-6 sm:p-8 ${className}`}>
      <div className="mb-6 flex items-center gap-3">
        <span className="section-index" aria-hidden="true">
          {index}
        </span>
        <div>
          <h2 id={headingId} className="font-display text-2xl tracking-tight text-ink">
            {title}
          </h2>
          <p className="text-sm text-ink/70">{description}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-12">{children}</div>
    </fieldset>
  );
}

/** The event brief: what, when, budget and guests, plus optional details. */
export default function EventForm({ onSubmit, isSubmitting }: EventFormProps) {
  const today = getTodayDateString();
  const [preset, setPreset] = useState<string>(PRESET_EVENT_TYPES[2]);
  const [customEventType, setCustomEventType] = useState("");
  const [values, setValues] = useState<Omit<EventFormValues, "eventType">>(() => ({
    date: defaultEventDate(),
    budget: "250000",
    currency: "INR",
    guests: "120",
    startTime: DEFAULT_START_TIME,
    location: "",
    requirements: "",
  }));
  const [errors, setErrors] = useState<FieldErrors>({});

  const isCustom = preset === CUSTOM_EVENT_TYPE;
  const set =
    <K extends keyof typeof values>(key: K) =>
    (value: (typeof values)[K]) =>
      setValues((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = validateEventForm(
      { ...values, eventType: isCustom ? customEventType : preset },
      today
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.input);
  };

  const symbol = CURRENCY_SYMBOLS[values.currency].trim();
  const perGuest = budgetPerGuest(values.budget, values.guests);
  const daysAway = isValidCalendarDate(values.date) ? daysBetween(today, values.date) : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="surface overflow-hidden">
      <FormStep
        index={1}
        title="The essentials"
        description="What, when, how much and for how many."
      >
        <FormField
          id="event-type-select"
          label="Event type"
          error={errors.eventType}
          className="md:col-span-12"
        >
          {(control) => (
            <>
              <div
                role="group"
                aria-label="Quick pick event type"
                className="mb-3 flex flex-wrap gap-2"
              >
                {PRESET_EVENT_TYPES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={preset === option}
                    onClick={() => setPreset(option)}
                    className="chip"
                  >
                    {option}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={isCustom}
                  onClick={() => setPreset(CUSTOM_EVENT_TYPE)}
                  className="chip"
                >
                  <span aria-hidden="true">+ </span>Something else
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  {...control}
                  value={preset}
                  onChange={(e) => setPreset(e.target.value)}
                  className="field"
                >
                  {PRESET_EVENT_TYPES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                  <option value={CUSTOM_EVENT_TYPE}>Custom event type...</option>
                </select>
                {isCustom && (
                  <div>
                    <label htmlFor="custom-event-type" className="sr-only">
                      Custom event type
                    </label>
                    <input
                      id="custom-event-type"
                      type="text"
                      maxLength={LIMITS.eventTypeMax}
                      autoFocus
                      placeholder="e.g. Rooftop vinyl listening session"
                      value={customEventType}
                      onChange={(e) => setCustomEventType(e.target.value)}
                      aria-describedby={control["aria-describedby"]}
                      aria-invalid={control["aria-invalid"]}
                      className="field"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </FormField>

        <FormField
          id="event-date"
          label="Date"
          error={errors.date}
          hint={preparationHint(daysAway)}
          className="md:col-span-4"
        >
          {(control) => (
            <input
              {...control}
              type="date"
              required
              min={today}
              value={values.date}
              onChange={(e) => set("date")(e.target.value)}
              className="field"
            />
          )}
        </FormField>

        <FormField
          id="event-budget"
          label={`Total budget (${symbol})`}
          error={errors.budget}
          hint={
            perGuest !== null
              ? `≈ ${symbol}${perGuest.toLocaleString()} per guest`
              : "Everything included: venue, food, staff, extras."
          }
          className="md:col-span-5"
        >
          {(control) => (
            <div className="flex items-stretch gap-2">
              <label htmlFor="event-currency" className="sr-only">
                Currency
              </label>
              <select
                id="event-currency"
                value={values.currency}
                onChange={(e) => set("currency")(e.target.value as CurrencyCode)}
                className="field font-mono-tech w-[5.75rem] shrink-0 text-sm"
              >
                {SUPPORTED_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              <input
                {...control}
                type="number"
                required
                min={LIMITS.budgetMin}
                max={LIMITS.budgetMax}
                step="any"
                inputMode="decimal"
                value={values.budget}
                onChange={(e) => set("budget")(e.target.value)}
                className="field tabular-nums"
              />
            </div>
          )}
        </FormField>

        <FormField
          id="event-guests"
          label="Guests"
          error={errors.guests}
          hint={`${LIMITS.guestsMin} to ${LIMITS.guestsMax.toLocaleString("en-US")}`}
          className="md:col-span-3"
        >
          {(control) => (
            <input
              {...control}
              type="number"
              required
              min={LIMITS.guestsMin}
              max={LIMITS.guestsMax}
              step={1}
              inputMode="numeric"
              value={values.guests}
              onChange={(e) => set("guests")(e.target.value)}
              className="field tabular-nums"
            />
          )}
        </FormField>
      </FormStep>

      <FormStep
        index={2}
        title="The details"
        description="Optional, but they make the plan much more realistic."
        className="border-t border-[rgba(15,31,26,0.1)] bg-sand/60"
      >
        <FormField
          id="event-start-time"
          label="Guests arrive at"
          error={errors.startTime}
          className="md:col-span-4"
        >
          {(control) => (
            <input
              {...control}
              type="time"
              value={values.startTime}
              onChange={(e) => set("startTime")(e.target.value)}
              className="field tabular-nums"
            />
          )}
        </FormField>

        <FormField
          id="event-location"
          label="City or venue"
          optional
          error={errors.location}
          className="md:col-span-8"
        >
          {(control) => (
            <input
              {...control}
              type="text"
              autoComplete="address-level2"
              maxLength={LIMITS.locationMax}
              placeholder="e.g. Pune, or The Grand Hall, Bengaluru"
              value={values.location}
              onChange={(e) => set("location")(e.target.value)}
              className="field"
            />
          )}
        </FormField>

        <FormField
          id="event-requirements"
          label="Special requirements"
          optional
          error={errors.requirements}
          hint={`${values.requirements.length}/${LIMITS.requirementsMax} · every requirement gets a checklist task and a budget line.`}
          className="md:col-span-12"
          extra={
            <div
              role="group"
              aria-label="Add a common requirement"
              className="mt-2.5 flex flex-wrap gap-2"
            >
              {REQUIREMENT_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() =>
                    set("requirements")(appendRequirement(values.requirements, suggestion))
                  }
                  className="chip"
                >
                  <span aria-hidden="true">+ </span>
                  {suggestion}
                </button>
              ))}
            </div>
          }
        >
          {(control) => (
            <textarea
              {...control}
              rows={2}
              maxLength={LIMITS.requirementsMax}
              placeholder="e.g. 30% vegetarian, wheelchair access, outdoor with rain backup, no alcohol"
              value={values.requirements}
              onChange={(e) => set("requirements")(e.target.value)}
              className="field resize-y"
            />
          )}
        </FormField>
      </FormStep>

      <div className="flex flex-col items-stretch justify-between gap-4 border-t border-[rgba(15,31,26,0.1)] px-6 py-5 sm:flex-row sm:items-center sm:px-8">
        <p className="text-sm text-ink/75">
          <span className="font-medium text-ink">Takes about a minute.</span> Watch the three agents
          draft, check and fix your plan live.
        </p>
        <MagneticButton
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="btn btn-primary min-h-[52px] px-7 text-base"
        >
          {isSubmitting ? "Convening Trio..." : "Commission Plan"}
          <span aria-hidden="true">→</span>
        </MagneticButton>
      </div>
    </form>
  );
}
