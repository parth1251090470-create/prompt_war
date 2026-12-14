import { EVENT_INPUT_LIMITS } from "@/lib/schemas/event";
import { appendRequirement } from "@/lib/client/eventForm";
import FormField from "@/components/FormField";

/** Common requirements offered as one-tap chips. */
const REQUIREMENT_SUGGESTIONS = [
  "Vegetarian options",
  "Wheelchair access",
  "No alcohol",
  "Kids' corner",
  "Rain backup",
  "Live music",
];

interface RequirementsFieldProps {
  value: string;
  error?: string;
  onChange: (requirements: string) => void;
}

/** Special requirements as free text, with chips that append common ones. */
export default function RequirementsField({ value, error, onChange }: RequirementsFieldProps) {
  const max = EVENT_INPUT_LIMITS.requirementsMax;
  return (
    <FormField
      id="event-requirements"
      label="Special requirements"
      optional
      error={error}
      hint={`${value.length}/${max} · every requirement gets a checklist task and a budget line.`}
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
              onClick={() => onChange(appendRequirement(value, suggestion))}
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
          maxLength={max}
          placeholder="e.g. 30% vegetarian, wheelchair access, outdoor with rain backup, no alcohol"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="field resize-y"
        />
      )}
    </FormField>
  );
}
