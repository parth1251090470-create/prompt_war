"use client";

import { useState, type FormEvent } from "react";
import {
  DEFAULT_START_TIME,
  EVENT_INPUT_LIMITS,
  PRESET_EVENT_TYPES,
  type EventInput,
} from "@/lib/schemas/event";
import { daysBetween, getTodayDateString, isValidCalendarDate } from "@/lib/dates";
import {
  defaultEventDate,
  preparationHint,
  stressTestFormValues,
  validateEventForm,
  type EventFormValues,
  type FieldErrors,
} from "@/lib/client/eventForm";
import BudgetField from "@/components/BudgetField";
import EventTypePicker, { CUSTOM_EVENT_TYPE } from "@/components/EventTypePicker";
import FormField from "@/components/FormField";
import FormStep from "@/components/FormStep";
import MagneticButton from "@/components/MagneticButton";
import RequirementsField from "@/components/RequirementsField";

interface EventFormProps {
  onSubmit: (input: EventInput) => void;
  isSubmitting: boolean;
}

const LIMITS = EVENT_INPUT_LIMITS;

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

  const handleStressTest = () => {
    const sample = stressTestFormValues();
    setPreset(CUSTOM_EVENT_TYPE);
    setCustomEventType(sample.customEventType);
    setValues(sample.values);
    setErrors({});
  };

  const daysAway = isValidCalendarDate(values.date) ? daysBetween(today, values.date) : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="surface overflow-hidden">
      <FormStep
        index={1}
        title="The essentials"
        description="What, when, how much and for how many."
      >
        <EventTypePicker
          preset={preset}
          customEventType={customEventType}
          error={errors.eventType}
          onPresetChange={setPreset}
          onCustomChange={setCustomEventType}
        />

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

        <BudgetField
          budget={values.budget}
          currency={values.currency}
          guests={values.guests}
          error={errors.budget}
          onBudgetChange={set("budget")}
          onCurrencyChange={set("currency")}
        />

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

        <RequirementsField
          value={values.requirements}
          error={errors.requirements}
          onChange={set("requirements")}
        />
      </FormStep>

      <div className="flex flex-col items-stretch justify-between gap-4 border-t border-[rgba(15,31,26,0.1)] px-6 py-5 sm:flex-row sm:items-center sm:px-8">
        <p className="text-sm text-ink/75">
          <span className="font-medium text-ink">Takes about a minute.</span> Watch the three agents
          draft, check and fix your plan live.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleStressTest}
            className="btn btn-secondary min-h-[44px] px-4 text-sm"
          >
            Load stress test
          </button>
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
      </div>
    </form>
  );
}
