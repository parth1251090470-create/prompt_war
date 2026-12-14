"use client";

import type { AgentName } from "@/lib/schemas/event";
import type { AgentUiState } from "@/lib/client/agentRun";

interface AgentTrioStageProps {
  agents: Record<AgentName, AgentUiState>;
  activeRevision: number;
  trail: string[];
  milestoneAnnouncement: string;
  isDemoMode: boolean;
  isCached: boolean;
}

const AGENT_META: Array<{
  key: AgentName;
  numeral: string;
  name: string;
  role: string;
  avatarClass: string;
}> = [
  {
    key: "mastermind",
    numeral: "I",
    name: "Mastermind",
    role: "Breaks the brief into tasks",
    avatarClass: "bg-ink text-bone",
  },
  {
    key: "workhorse",
    numeral: "II",
    name: "Workhorse",
    role: "Builds schedule · budget · checklist",
    avatarClass: "bg-pond-soft text-bone",
  },
  {
    key: "devils_advocate",
    numeral: "III",
    name: "Devil's Advocate",
    role: "Finds mistakes, sends work back",
    avatarClass: "bg-vermilion text-bone",
  },
];

const STATE_PILL: Record<AgentUiState["stateLabel"], string> = {
  IDLE: "pill-muted",
  WORKING: "pill-teal",
  DONE: "pill-teal",
  APPROVED: "pill-solid-teal",
  "SENT BACK": "pill-red",
  "NEEDS REVIEW": "pill-solid-red",
};

const FINISHED: Array<AgentUiState["stateLabel"]> = [
  "DONE",
  "APPROVED",
  "SENT BACK",
  "NEEDS REVIEW",
];

/** How far one agent is through the round: half while working, whole once finished. */
function agentProgress(label: AgentUiState["stateLabel"]): number {
  if (label === "WORKING") return 0.5;
  return FINISHED.includes(label) ? 1 : 0;
}

/** What the progress bar says when no agent has finished the plan yet. */
function waitingLabel(workingName: string | undefined, score: number): string {
  if (workingName) return `${workingName} is working…`;
  return score === 0 ? "Starting…" : "Handing over…";
}

/** The border of an agent card: teal while it works, vermilion when it raises an alert. */
function cardBorderClass(isWorking: boolean, isAlert: boolean): string {
  if (isWorking) return "border-pond/50 shadow-[0_0_0_4px_rgba(29,77,69,0.08)]";
  return isAlert ? "border-flame/40" : "border-[rgba(15,31,26,0.1)]";
}

/** Rough progress of the current round, for the bar above the agent cards. */
function roundProgress(agents: Record<AgentName, AgentUiState>): { pct: number; label: string } {
  const da = agents.devils_advocate.stateLabel;
  if (da === "APPROVED") return { pct: 100, label: "Plan approved" };
  if (da === "NEEDS REVIEW") return { pct: 100, label: "Finished — needs your review" };
  const score = AGENT_META.reduce(
    (sum, meta) => sum + agentProgress(agents[meta.key].stateLabel),
    0
  );
  const working = AGENT_META.find((meta) => agents[meta.key].stateLabel === "WORKING");
  return {
    pct: Math.max(4, Math.round((score / 3) * 100)),
    label: waitingLabel(working?.name, score),
  };
}

/** The live planning room: each agent's state, round progress and the execution trail. */
export default function AgentTrioStage({
  agents,
  activeRevision,
  trail,
  milestoneAnnouncement,
  isDemoMode,
  isCached,
}: AgentTrioStageProps) {
  const progress = roundProgress(agents);

  return (
    <section aria-labelledby="trio-stage-heading" className="surface p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Live planning room</p>
          <h2
            id="trio-stage-heading"
            className="font-display mt-1 text-2xl tracking-tight text-ink sm:text-3xl"
          >
            The Agent Trio — <span className="italic text-pond">Revision {activeRevision}</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoMode && <span className="pill pill-red">Demo mode</span>}
          {isCached && <span className="pill pill-teal">Cached replay</span>}
        </div>
      </div>

      {/* Screen-reader milestone announcements only */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {milestoneAnnouncement}
      </div>

      <div className="mt-5" aria-hidden="true">
        <div className="flex items-center justify-between text-xs text-ink/65">
          <span>{progress.label}</span>
          <span className="font-mono-tech tabular-nums">{progress.pct}%</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.08]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-pond to-pond-soft transition-[width] duration-500 ease-out"
            style={{ width: `${progress.pct}%` }}
          />
        </div>
      </div>

      <ol className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
        {AGENT_META.map((meta, idx) => {
          const current = agents[meta.key];
          const isWorking = current.stateLabel === "WORKING";
          const isAlert =
            current.stateLabel === "SENT BACK" || current.stateLabel === "NEEDS REVIEW";

          return (
            <li
              key={meta.key}
              className={`relative rounded-2xl border bg-white/60 p-5 transition-colors duration-300 ${cardBorderClass(isWorking, isAlert)}`}
            >
              {isWorking && <span className="working-sheen" aria-hidden="true" />}
              {idx < AGENT_META.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 -right-[1.05rem] z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-[rgba(15,31,26,0.12)] bg-linen text-xs text-pond md:flex"
                >
                  →
                </span>
              )}
              <div className="flex items-center justify-between gap-2">
                <span
                  aria-hidden="true"
                  className={`font-display flex h-10 w-10 items-center justify-center rounded-full text-sm italic ${meta.avatarClass}`}
                >
                  {meta.numeral}
                </span>
                <span className={`pill ${STATE_PILL[current.stateLabel]}`}>
                  {isWorking && <span className="status-dot status-dot-live" aria-hidden="true" />}
                  {current.stateLabel}
                </span>
              </div>

              <h3 className="font-display mt-3 text-2xl tracking-tight text-ink">{meta.name}</h3>
              <p className="text-xs text-ink/60">{meta.role}</p>

              <p className="mt-3 min-h-[3rem] text-sm leading-relaxed text-ink/85">
                {current.statusText}
              </p>
            </li>
          );
        })}
      </ol>

      {trail.length > 0 && (
        <details className="group mt-6 rounded-2xl border border-[rgba(15,31,26,0.1)] bg-white/40">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
            <span>
              Execution trail{" "}
              <span className="font-normal text-ink/60">· {trail.length} steps</span>
            </span>
            <span
              aria-hidden="true"
              className="text-pond transition-transform duration-200 group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          <ol className="space-y-0 px-5 pb-5">
            {trail.map((entry, idx) => (
              <li
                key={`${idx}-${entry}`}
                className="relative border-l border-[rgba(15,31,26,0.15)] py-1.5 pl-5 text-sm text-ink/80"
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-3 -left-[5px] h-2.5 w-2.5 rounded-full ${
                    entry.startsWith("Send-back") ? "bg-flame" : "bg-pond-soft"
                  }`}
                />
                <span className="font-mono-tech mr-2 text-xs text-ink/50">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                {entry}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
