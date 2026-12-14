import { EVENT_INPUT_LIMITS, PRESET_EVENT_TYPES } from "@/lib/schemas/event";
import FormField from "@/components/FormField";

/** The picker value that switches to a free-text event type. */
export const CUSTOM_EVENT_TYPE = "Custom";

interface EventTypePickerProps {
  /** A preset event type, or CUSTOM_EVENT_TYPE. */
  preset: string;
  customEventType: string;
  error?: string;
  onPresetChange: (preset: string) => void;
  onCustomChange: (eventType: string) => void;
}

/** Event type as one-tap chips and a select, with a text box for anything else. */
export default function EventTypePicker({
  preset,
  customEventType,
  error,
  onPresetChange,
  onCustomChange,
}: EventTypePickerProps) {
  const isCustom = preset === CUSTOM_EVENT_TYPE;
  return (
    <FormField id="event-type-select" label="Event type" error={error} className="md:col-span-12">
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
                onClick={() => onPresetChange(option)}
                className="chip"
              >
                {option}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={isCustom}
              onClick={() => onPresetChange(CUSTOM_EVENT_TYPE)}
              className="chip"
            >
              <span aria-hidden="true">+ </span>Something else
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              {...control}
              value={preset}
              onChange={(e) => onPresetChange(e.target.value)}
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
                  maxLength={EVENT_INPUT_LIMITS.eventTypeMax}
                  autoFocus
                  placeholder="e.g. Rooftop vinyl listening session"
                  value={customEventType}
                  onChange={(e) => onCustomChange(e.target.value)}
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
  );
}
