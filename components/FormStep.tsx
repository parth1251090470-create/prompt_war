import type { ReactNode } from "react";

interface FormStepProps {
  index: number;
  title: string;
  description: string;
  className?: string;
  children: ReactNode;
}

/** A numbered group of brief fields, announced to screen readers by its heading. */
export default function FormStep({
  index,
  title,
  description,
  className = "",
  children,
}: FormStepProps) {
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
