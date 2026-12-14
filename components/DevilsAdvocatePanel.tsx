"use client";

import { useState } from "react";
import type { CritiqueIssue, RevisionRecord } from "@/lib/schemas/event";
import { buildRevisionAreaDiffs, type AreaDiffSummary } from "@/lib/client/revisionDiff";

interface DevilsAdvocatePanelProps {
  revisions: RevisionRecord[];
  summary: string;
  approved: boolean;
  unresolvedIssues: CritiqueIssue[];
}

const SOURCE_LABEL: Record<CritiqueIssue["source"], string> = {
  validator: "Code Guardrail",
  devils_advocate: "LLM Critic",
  user: "Your Change",
};

function IssueList({
  issues,
  keyPrefix,
  fixLabel,
}: {
  issues: CritiqueIssue[];
  keyPrefix: string;
  fixLabel: string;
}) {
  return (
    <ul className="space-y-2">
      {issues.map((issue, idx) => (
        <li
          key={`${keyPrefix}-${idx}`}
          className="rounded-2xl border border-[rgba(15,31,26,0.08)] bg-white/60 p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className={`pill ${issue.severity === "low" ? "pill-muted" : "pill-red"}`}>
              {issue.severity} · {issue.area}
            </span>
            <span className="text-xs text-ink/55">Source: {SOURCE_LABEL[issue.source]}</span>
          </div>
          <p className="mt-2 text-sm font-medium leading-relaxed text-ink">{issue.problem}</p>
          <p className="mt-1.5 flex gap-2 text-sm leading-relaxed text-pond">
            <span aria-hidden="true">→</span>
            <span>
              {fixLabel}: {issue.fix_instruction}
            </span>
          </p>
        </li>
      ))}
    </ul>
  );
}

function AreaDiffCard({
  diff,
  revisionNumber,
  isOpen,
  onToggle,
}: {
  diff: AreaDiffSummary;
  revisionNumber: number;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const detailsId = `rev-${revisionNumber}-${diff.area}-details`;
  const count = diff.issues.length;
  const noun = count === 1 ? "issue" : "issues";

  return (
    <div className="rounded-2xl border border-[rgba(15,31,26,0.12)] bg-white/65 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wider uppercase text-ink">
          {diff.areaLabel}
        </span>
        <span className={`pill ${diff.resolved ? "pill-muted" : "pill-red"}`}>
          {diff.resolved ? "Fixed" : "Still open"}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-3 border-t border-[rgba(15,31,26,0.08)] pt-3 sm:grid-cols-2">
        <div>
          <dt className="text-[11px] font-semibold tracking-wider uppercase text-alert">Before</dt>
          <dd className="mt-1 text-sm leading-relaxed text-ink/85">{diff.beforeSummary}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold tracking-wider uppercase text-pond">After</dt>
          <dd className="mt-1 text-sm leading-relaxed text-ink/85">{diff.afterSummary}</dd>
        </div>
      </dl>

      <div className="mt-3 border-t border-[rgba(15,31,26,0.08)] pt-2">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={detailsId}
          onClick={onToggle}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold tracking-wider uppercase text-pond hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pond"
        >
          <span aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
          <span>
            {isOpen
              ? `Hide ${diff.areaLabel} issue details`
              : `View ${count} ${diff.areaLabel} ${noun} details`}
          </span>
        </button>

        {isOpen && (
          <div id={detailsId} className="mt-3">
            <IssueList
              issues={diff.issues}
              keyPrefix={`rev-${revisionNumber}-${diff.area}`}
              fixLabel="Fix requested"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Devil's Advocate's verdict, the send-back history and any issues still open. */
export default function DevilsAdvocatePanel({
  revisions,
  summary,
  approved,
  unresolvedIssues,
}: DevilsAdvocatePanelProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const needsReview = !approved;

  const toggleArea = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section
      aria-labelledby="devils-advocate-heading"
      className="surface reveal-stagger reveal-delay-4 scroll-mt-24 p-6 sm:p-8"
    >
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        <div className="md:col-span-4">
          <span className="section-index bg-flame/10 text-alert">04</span>
          <h2
            id="devils-advocate-heading"
            className="font-display mt-3 text-3xl tracking-tight text-ink"
          >
            Devil&apos;s Advocate <span className="italic text-alert">Notes</span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">{summary}</p>
        </div>

        <div className="space-y-6 md:col-span-8">
          {needsReview ? (
            <div role="status" className="rounded-2xl border border-flame/35 bg-flame/[0.05] p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-alert">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-vermilion text-xs text-white"
                >
                  !
                </span>
                Not approved — needs human review
              </h3>
              <p className="mt-2 text-sm text-ink/80">
                {unresolvedIssues.length > 0
                  ? `${unresolvedIssues.length} issue(s) were still open after the final revision. Review them before using this plan.`
                  : "Devil's Advocate did not approve the final draft but listed no specific issues. Review the plan before using it."}
              </p>
              {unresolvedIssues.length > 0 && (
                <div className="mt-4">
                  <IssueList issues={unresolvedIssues} keyPrefix="open" fixLabel="Suggested fix" />
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-pond/25 bg-pond/[0.06] p-5">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pond text-sm text-white"
              >
                ✓
              </span>
              <div>
                <h3 className="text-sm font-semibold text-pond">Approved and ready to use</h3>
                <p className="mt-1 text-sm text-ink/75">
                  {revisions.length === 0
                    ? "First draft passed all deterministic validators and Devil's Advocate checks without requiring a send-back revision."
                    : `Every issue found was fixed in ${revisions.length} revision round${revisions.length === 1 ? "" : "s"}. The before-and-after changes are shown below.`}
                </p>
              </div>
            </div>
          )}

          {revisions.length > 0 && (
            <ol className="space-y-6">
              {revisions.map((rev, idx) => {
                const diffs = buildRevisionAreaDiffs(
                  rev,
                  unresolvedIssues,
                  idx === revisions.length - 1
                );
                return (
                  <li key={rev.revision} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-alert">
                        Revision {rev.revision} — Sent back to Workhorse (
                        {rev.fixedAreas.join(", ")})
                      </h3>
                      <span className="pill pill-muted">
                        {rev.issues.length} issue(s) sent back
                      </span>
                    </div>

                    <div className="space-y-3">
                      {diffs.map((diff) => {
                        const key = `${rev.revision}-${diff.area}`;
                        return (
                          <AreaDiffCard
                            key={key}
                            diff={diff}
                            revisionNumber={rev.revision}
                            isOpen={Boolean(expanded[key])}
                            onToggle={() => toggleArea(key)}
                          />
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
