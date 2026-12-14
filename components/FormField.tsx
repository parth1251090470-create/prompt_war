import type { ReactNode } from "react";

/** Accessibility props a FormField hands to its control. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid": boolean;
}

interface FormFieldProps {
  id: string;
  label: ReactNode;
  error?: string;
  /** Shown under the control while there is no error. */
  hint?: ReactNode;
  /** Optional fields get an "(optional)" note in the label. */
  optional?: boolean;
  className?: string;
  /** Extra content under the control, before the hint (e.g. suggestion chips). */
  extra?: ReactNode;
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * A labelled form field. It links the control to its error or hint through
 * aria-describedby and marks it aria-invalid, so screen readers announce both.
 */
/** The element that describes the control: its error when there is one, else its hint. */
function describedById(
  hasError: boolean,
  hasHint: boolean,
  errorId: string,
  hintId: string
): string | undefined {
  if (hasError) return errorId;
  return hasHint ? hintId : undefined;
}

/** A labelled form field whose control is linked to its error or hint for screen readers. */
export default function FormField({
  id,
  label,
  error,
  hint,
  optional = false,
  className,
  extra,
  children,
}: FormFieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = describedById(Boolean(error), Boolean(hint), errorId, hintId);

  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">
        {label}
        {optional && <span className="font-normal text-ink/60"> (optional)</span>}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": Boolean(error) })}
      {extra}
      {error ? (
        <p id={errorId} role="alert" className="mt-2 text-xs font-medium text-alert">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="mt-2 text-xs text-ink/70">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
