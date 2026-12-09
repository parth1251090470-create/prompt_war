"use client";

import { useState, type FormEvent } from "react";
import { REFINE_INSTRUCTION_MAX, type RefinementRecord } from "@/lib/schemas/event";

interface RefinePanelProps {
  /** Resolves true when the change was applied; the text box is cleared only then. */
  onRefine: (instruction: string) => Promise<boolean>;
  isRefining: boolean;
  error: string | null;
  history: RefinementRecord[];
  /** Disables the form, e.g. while a new plan is being generated. */
  disabled?: boolean;
}

const SUGGESTIONS = [
  "Guest count went up by 30",
  "Cut the total budget by 15%",
  "Move dinner 30 minutes later",
  "Add a photo booth for guests",
];

/**
 * "Refine with AI": the user describes a change in plain words and the three agents
 * update only the affected sections, then review the result again.
 */
export default function RefinePanel({
  onRefine,
  isRefining,
  error,
  history,
  disabled = false,
}: RefinePanelProps) {
  const [instruction, setInstruction] = useState("");
  const trimmed = instruction.trim();
  const canSubmit = !isRefining && !disabled && trimmed.length >= 3;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    // Kept on failure so the user can retry or edit it without retyping.
    if (await onRefine(trimmed)) setInstruction("");
  };

  return (
    <section aria-labelledby="refine-heading" className="surface-ink no-print p-6 sm:p-8">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="md:col-span-4">
          <p className="inline-flex items-center gap-2 rounded-full bg-bone/10 px-3 py-1 font-mono-tech text-[11px] tracking-[0.2em] text-bone/80 uppercase">
            <span aria-hidden="true">✦</span> Refine with AI
          </p>
          <h2 id="refine-heading" className="font-display mt-3 text-3xl tracking-tight text-bone">
            Something <span className="italic text-coral">changed?</span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-bone/70">
            Describe it in plain words. Mastermind works out what it affects, Workhorse updates only
            those sections, and Devil&apos;s Advocate checks the result again.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="md:col-span-8">
          <label
            htmlFor="refine-instruction"
            className="mb-2 block text-sm font-medium text-bone/85"
          >
            Your change
          </label>
          <textarea
            id="refine-instruction"
            rows={2}
            maxLength={REFINE_INSTRUCTION_MAX}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="e.g. We now expect 150 guests and need a kids' corner"
            disabled={isRefining || disabled}
            aria-describedby={error ? "refine-error" : undefined}
            className="min-h-[56px] w-full resize-y rounded-2xl border border-bone/20 bg-bone/[0.07] px-4 py-3 text-base text-bone placeholder:text-bone/40 transition focus:border-bone/60 focus:bg-bone/10 focus:outline-none disabled:opacity-60"
          />

          <div role="group" className="mt-3 flex flex-wrap gap-2" aria-label="Example changes">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setInstruction(suggestion)}
                disabled={isRefining || disabled}
                className="chip-on-dark"
              >
                {suggestion}
              </button>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button type="submit" disabled={!canSubmit} className="btn btn-primary">
              {isRefining ? (
                <>
                  <span className="status-dot status-dot-live" aria-hidden="true" />
                  Agents are updating the plan...
                </>
              ) : (
                <>
                  Refine plan <span aria-hidden="true">→</span>
                </>
              )}
            </button>
            <span className="font-mono-tech text-[11px] text-bone/50">
              {instruction.length}/{REFINE_INSTRUCTION_MAX}
            </span>
          </div>

          {error && (
            <p
              id="refine-error"
              role="alert"
              className="mt-3 rounded-xl border border-coral/40 bg-flame/15 px-3.5 py-2.5 text-sm text-blush"
            >
              {error}
            </p>
          )}
        </form>
      </div>

      {history.length > 0 && (
        <div className="mt-6 border-t border-bone/10 pt-5 md:ml-[33.333%] md:pl-6">
          <p className="font-mono-tech text-[11px] tracking-[0.2em] text-bone/60 uppercase">
            Changes applied ({history.length})
          </p>
          <ol className="mt-3 space-y-2">
            {history.map((record, idx) => (
              <li
                key={`${record.timestamp}-${idx}`}
                className="flex flex-wrap items-center gap-2 text-sm text-bone/90"
              >
                <span aria-hidden="true" className="text-mint">
                  ✓
                </span>
                <span>&ldquo;{record.instruction}&rdquo;</span>
                {record.changedAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-full bg-bone/10 px-2 py-0.5 font-mono-tech text-[10px] tracking-[0.12em] text-bone/70 uppercase"
                  >
                    {area}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
