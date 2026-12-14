"use client";

import { useEffect, useRef, useState } from "react";
import type { FinalPlan } from "@/lib/schemas/event";
import { formatDisplayDate, shiftDate } from "@/lib/dates";
import { buildPlanIcs } from "@/lib/export/ics";

interface ExportToolbarProps {
  plan: FinalPlan;
  planId: string;
  onReset: () => void;
}

type CopyStatus = "idle" | "copied" | "failed";

/** What the copy button and the screen-reader announcement say in each copy state. */
const COPY_TEXT: Record<CopyStatus, { button: string; announcement: string }> = {
  idle: { button: "Copy as text", announcement: "" },
  copied: { button: "Copied text", announcement: "Plan copied to clipboard." },
  failed: {
    button: "Copy failed — use Download",
    announcement: "Copy failed. Use Download JSON instead.",
  },
};

function fileSlug(plan: FinalPlan): string {
  const name = plan.input.eventType
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${name || "event"}-${plan.input.date}`;
}

function downloadFile(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the browser has started the download; revoking synchronously can cancel it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatPlanAsText(plan: FinalPlan): string {
  const lines: string[] = [
    `THE AGENT TRIO — EVENT PLAN`,
    `${plan.input.eventType} | ${formatDisplayDate(plan.input.date)}, guests arrive ${plan.input.startTime}${plan.input.location ? ` | ${plan.input.location}` : ""} | ${plan.input.guests} guests | ${plan.input.currency} ${plan.input.budget.toLocaleString()}`,
    ...(plan.input.requirements ? [`Special requirements: ${plan.input.requirements}`] : []),
    ``,
    `01. SCHEDULE`,
    ...plan.schedule.map(
      (s) => `- ${s.startTime}–${s.endTime}: ${s.title} (${s.owner}) — ${s.notes}`
    ),
    ``,
    `02. BUDGET SPLIT`,
    ...plan.budget.items.map(
      (b) =>
        `- ${b.category}: ${plan.input.currency} ${b.amount.toLocaleString()} (${b.percentage}%) — ${b.rationale}`
    ),
    `Note: ${plan.budget.contingencyNote}`,
    ``,
    `03. CHECKLIST`,
    ...[...plan.checklist]
      .sort((a, b) => b.dueDaysBefore - a.dueDaysBefore)
      .map(
        (c) =>
          `[ ] ${c.task} (${c.quantityHint}; due ${formatDisplayDate(shiftDate(plan.input.date, -c.dueDaysBefore))})`
      ),
    ``,
    `04. DEVIL'S ADVOCATE SUMMARY`,
    plan.devilAdvocateSummary,
    ...(plan.approved
      ? []
      : [
          ``,
          `NOT APPROVED — NEEDS HUMAN REVIEW`,
          ...plan.unresolvedIssues.map((i) => `! [${i.severity}/${i.area}] ${i.problem}`),
        ]),
  ];
  return lines.join("\n");
}

/** Plan actions: copy as text, add to calendar (.ics), print or save as PDF, download JSON. */
export default function ExportToolbar({ plan, planId, onReset }: ExportToolbarProps) {
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    },
    []
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatPlanAsText(plan));
      setCopyStatus("copied");
    } catch {
      // Clipboard access can be denied (permissions, insecure context, unfocused page).
      setCopyStatus("failed");
    }
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => setCopyStatus("idle"), 2500);
  };

  const handleDownloadJson = () => {
    downloadFile(JSON.stringify(plan, null, 2), "application/json", `${fileSlug(plan)}.json`);
  };

  const handleDownloadCalendar = () => {
    downloadFile(
      buildPlanIcs(plan, planId),
      "text/calendar;charset=utf-8",
      `${fileSlug(plan)}.ics`
    );
  };

  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <button type="button" onClick={onReset} className="btn btn-ghost">
        <span aria-hidden="true">←</span> Plan another event
      </button>

      <div className="flex flex-wrap items-center gap-3">
        <span className="sr-only" aria-live="polite">
          {COPY_TEXT[copyStatus].announcement}
        </span>
        <button type="button" onClick={handleCopy} className="btn btn-ghost">
          {COPY_TEXT[copyStatus].button}
        </button>

        <button
          type="button"
          onClick={handleDownloadCalendar}
          title="Deadlines and run-of-show for Google Calendar, Outlook or Apple Calendar"
          className="btn btn-ghost"
        >
          Add to calendar (.ics)
        </button>

        <button type="button" onClick={() => window.print()} className="btn btn-ghost">
          Print / PDF
        </button>

        <button type="button" onClick={handleDownloadJson} className="btn btn-dark">
          Download JSON
        </button>
      </div>
    </div>
  );
}
