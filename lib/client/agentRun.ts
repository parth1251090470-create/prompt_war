import type { AgentName, CritiqueArea, StreamEvent } from "@/lib/schemas/event";

/** What the live planning room shows for one agent. */
export interface AgentUiState {
  statusText: string;
  stateLabel: "IDLE" | "WORKING" | "DONE" | "SENT BACK" | "APPROVED" | "NEEDS REVIEW";
}

/** The UI state of all three agents. */
export type AgentsUiState = Record<AgentName, AgentUiState>;

/** Everything the live planning room shows while (and after) the agents run. */
export interface AgentRunState {
  agents: AgentsUiState;
  activeRevision: number;
  /** One line per finished step, for the execution trail. */
  trail: string[];
  /** The latest milestone, read out by screen readers. */
  announcement: string;
  isDemoMode: boolean;
  isCached: boolean;
}

/** What can happen to a run: a streamed event arrives, or the run is reset for a new one. */
export type AgentRunAction =
  | { type: "reset"; isDemoMode?: boolean; announcement?: string }
  | { type: "event"; event: StreamEvent; isRefinement: boolean };

/** All three agents idle, before a run starts. */
export const INITIAL_AGENTS: AgentsUiState = {
  mastermind: { statusText: "Awaiting event brief.", stateLabel: "IDLE" },
  workhorse: { statusText: "Standing by for task assignments.", stateLabel: "IDLE" },
  devils_advocate: { statusText: "Ready to audit draft & guardrails.", stateLabel: "IDLE" },
};

/** The run state before the first event arrives. */
export const INITIAL_RUN_STATE: AgentRunState = {
  agents: INITIAL_AGENTS,
  activeRevision: 0,
  trail: [],
  announcement: "",
  isDemoMode: false,
  isCached: false,
};

/** Devil's Advocate verdicts that a later "done" event must not overwrite. */
const STICKY_VERDICTS: ReadonlyArray<AgentUiState["stateLabel"]> = ["SENT BACK", "NEEDS REVIEW"];

/** Names the sections Workhorse is working on, e.g. "schedule, budget". */
export function formatAreasLabel(areas?: CritiqueArea[]): string {
  if (!areas || areas.length === 0) return "all sections";
  return areas.join(", ");
}

function withAgent(state: AgentRunState, agent: AgentName, next: AgentUiState): AgentsUiState {
  return { ...state.agents, [agent]: next };
}

/** Agents that were still working when a run failed have stopped. */
function stopWorkingAgents(agents: AgentsUiState): AgentsUiState {
  const stopped = { ...agents };
  for (const name of Object.keys(stopped) as AgentName[]) {
    if (stopped[name].stateLabel === "WORKING") {
      stopped[name] = { statusText: "Stopped.", stateLabel: "IDLE" };
    }
  }
  return stopped;
}

function startAnnouncement(event: Extract<StreamEvent, { type: "agent_start" }>): string | null {
  if (event.agent === "mastermind") return "Mastermind started decomposing the event brief.";
  if (event.agent === "workhorse" && event.revision > 0) {
    return `Workhorse started Revision ${event.revision} on ${formatAreasLabel(event.areas)}.`;
  }
  return null;
}

function applyCritique(
  state: AgentRunState,
  event: Extract<StreamEvent, { type: "critique" }>
): AgentRunState {
  const count = event.issues.length;
  if (event.sentBack) {
    return {
      ...state,
      agents: withAgent(state, "devils_advocate", {
        statusText: event.summary,
        stateLabel: "SENT BACK",
      }),
      announcement: `Devil's Advocate flagged ${count} issue(s) and sent work back for Revision ${event.revision + 1}.`,
    };
  }
  if (!event.approved) {
    return {
      ...state,
      agents: withAgent(state, "devils_advocate", {
        statusText: event.summary,
        stateLabel: "NEEDS REVIEW",
      }),
      announcement: `Devil's Advocate could not approve the plan; ${count} issue(s) remain unresolved.`,
    };
  }
  return {
    ...state,
    agents: withAgent(state, "devils_advocate", {
      statusText: event.summary,
      stateLabel: "APPROVED",
    }),
    announcement: "Devil's Advocate approved the event plan.",
  };
}

function applyEvent(
  state: AgentRunState,
  event: StreamEvent,
  isRefinement: boolean
): AgentRunState {
  switch (event.type) {
    case "agent_start":
      return {
        ...state,
        activeRevision: event.revision,
        agents: withAgent(state, event.agent, { statusText: event.status, stateLabel: "WORKING" }),
        announcement: startAnnouncement(event) ?? state.announcement,
      };
    case "agent_done": {
      const current = state.agents[event.agent].stateLabel;
      const keepVerdict = event.agent === "devils_advocate" && STICKY_VERDICTS.includes(current);
      return {
        ...state,
        isDemoMode: state.isDemoMode || Boolean(event.isDemoMode),
        agents: withAgent(state, event.agent, {
          statusText: event.status,
          stateLabel: keepVerdict ? current : "DONE",
        }),
        trail: [
          ...state.trail,
          `${event.agent.replace("_", " ")} (rev ${event.revision}): ${event.status}`,
        ],
      };
    }
    case "critique":
      return applyCritique(state, event);
    case "revision":
      return {
        ...state,
        activeRevision: event.revision,
        trail: [
          ...state.trail,
          `Send-back -> Revision ${event.revision} (${event.fixedAreas.join(", ")})`,
        ],
      };
    case "complete":
      return {
        ...state,
        isDemoMode: event.plan.isDemoMode,
        isCached: event.cached,
        announcement: event.plan.approved
          ? "Event plan complete and approved."
          : "Event plan complete, but it still has unresolved issues to review.",
      };
    case "error":
      return {
        ...state,
        agents: stopWorkingAgents(state.agents),
        announcement: isRefinement
          ? `Refinement failed: ${event.message}`
          : `Error: ${event.message}`,
      };
  }
}

/** Reducer for the live planning room: turns server stream events into what it shows. */
export function agentRunReducer(state: AgentRunState, action: AgentRunAction): AgentRunState {
  if (action.type === "reset") {
    return {
      ...INITIAL_RUN_STATE,
      isDemoMode: action.isDemoMode ?? false,
      announcement: action.announcement ?? "",
    };
  }
  return applyEvent(state, action.event, action.isRefinement);
}
