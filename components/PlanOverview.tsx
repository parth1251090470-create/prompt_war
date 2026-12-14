"use client";

import type { ReactNode } from "react";
import type { FinalPlan } from "@/lib/schemas/event";
import { formatDisplayDate } from "@/lib/dates";
import { computePlanHealthScore } from "@/lib/client/healthScore";

interface PlanOverviewProps {
  plan: FinalPlan;
  /** Export and reset actions, shown under the summary. */
  actions: ReactNode;
}

const SECTION_LINKS = [
  { href: "#schedule-heading", label: "Schedule" },
  { href: "#budget-heading", label: "Budget" },
  { href: "#checklist-heading", label: "Checklist" },
  { href: "#devils-advocate-heading", label: "Review" },
];

const ICON_PATHS = {
  calendar:
    "M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  pin: "M12 21s-6-5.3-6-11a6 6 0 1 1 12 0c0 5.7-6 11-6 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  wallet: "M4 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 0 2-3h10M16 13h.01",
} as const;

function Icon({ name }: { name: keyof typeof ICON_PATHS }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-pond"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-[rgba(15,31,26,0.1)] bg-white/60 px-4 py-3.5">
      <dt className="eyebrow text-[10px] text-ink/60">{label}</dt>
      <dd className="font-display mt-1 text-2xl tracking-tight text-ink tabular-nums">{value}</dd>
      <dd className="text-xs text-ink/60">{detail}</dd>
    </div>
  );
}

function HealthBadge({ plan }: { plan: FinalPlan }) {
  const health = computePlanHealthScore(plan);
  const isHealthy = health.score >= 80 && plan.approved;
  return (
    <span className={`pill ${isHealthy ? "pill-teal" : "pill-red"}`} title={health.summary}>
      Health {health.score}/100 · {health.label}
    </span>
  );
}

/**
 * The plan at a glance: status, the brief, key numbers and shortcuts to each section.
 */
export default function PlanOverview({ plan, actions }: PlanOverviewProps) {
  const { input } = plan;
  const allocated = plan.budget.items.reduce((sum, item) => sum + item.amount, 0);
  const allocatedPct = input.budget > 0 ? Math.round((allocated / input.budget) * 100) : 0;
  const firstSlot = plan.schedule[0];
  const lastSlot = plan.schedule.at(-1);
  const essentials = plan.checklist.filter((item) => item.priority === "essential").length;
  const rounds = plan.revisions.length;

  return (
    <section aria-labelledby="plan-title" className="surface reveal-stagger p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-2">
        {plan.approved ? (
          <span className="pill pill-solid-teal">
            <span aria-hidden="true">✓</span> Verified plan
          </span>
        ) : (
          <span className="pill pill-solid-red">
            <span aria-hidden="true">!</span> Needs review
          </span>
        )}
        <span className="pill pill-muted">
          {rounds === 0 ? "Passed first review" : `${rounds} fix round${rounds === 1 ? "" : "s"}`}
        </span>
        <HealthBadge plan={plan} />
        {plan.refinements.length > 0 && (
          <span className="pill pill-teal">
            {plan.refinements.length} change{plan.refinements.length === 1 ? "" : "s"} applied
          </span>
        )}
        <p className="sr-only">
          {plan.approved ? "Verified Dossier" : "Draft Dossier — Needs Review"}
        </p>
      </div>

      <h2
        id="plan-title"
        className="font-display mt-4 text-3xl leading-tight tracking-tight text-ink sm:text-[2.6rem]"
      >
        {input.eventType}{" "}
        <span className="italic text-pond">— {input.guests.toLocaleString()} guests</span>
      </h2>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink/75">
        <li className="flex items-center gap-1.5">
          <Icon name="calendar" />
          {formatDisplayDate(input.date)}
        </li>
        <li className="flex items-center gap-1.5">
          <Icon name="clock" />
          guests arrive {input.startTime}
        </li>
        {input.location && (
          <li className="flex items-center gap-1.5">
            <Icon name="pin" />
            {input.location}
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <Icon name="wallet" />
          {input.currency} {input.budget.toLocaleString()} total budget
        </li>
      </ul>

      {input.requirements && (
        <p className="mt-3 max-w-3xl rounded-xl bg-pond/[0.07] px-3.5 py-2.5 text-sm text-ink/85">
          <span className="font-medium text-pond">Special requirements:</span> {input.requirements}
        </p>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Schedule"
          value={`${plan.schedule.length} slots`}
          detail={firstSlot && lastSlot ? `${firstSlot.startTime} – ${lastSlot.endTime}` : "—"}
        />
        <Stat
          label="Budget used"
          value={`${allocatedPct}%`}
          detail={`${input.currency} ${allocated.toLocaleString()} allocated`}
        />
        <Stat
          label="Checklist"
          value={`${plan.checklist.length} tasks`}
          detail={`${essentials} essential`}
        />
        <Stat
          label="Review"
          value={plan.approved ? "Passed" : "Open"}
          detail={
            plan.approved
              ? "Devil's Advocate approved"
              : `${plan.unresolvedIssues.length} issue(s) to check`
          }
        />
      </dl>

      <nav
        aria-label="Plan sections"
        className="no-print mt-6 flex flex-wrap items-center gap-2 border-t border-[rgba(15,31,26,0.1)] pt-5"
      >
        <span className="mr-1 text-sm text-ink/60">Jump to</span>
        {SECTION_LINKS.map((link) => (
          <a key={link.href} href={link.href} className="chip">
            {link.label}
          </a>
        ))}
      </nav>

      <div className="mt-5">{actions}</div>
    </section>
  );
}
