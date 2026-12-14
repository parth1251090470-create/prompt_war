import type { CritiqueArea, CritiqueIssue } from "@/lib/schemas/agentOutputs";
import type { FinalPlan } from "@/lib/schemas/plan";

/** The three agents of the trio. */
export type AgentName = "mastermind" | "workhorse" | "devils_advocate";

/** One Server-Sent Event from /api/plan or /api/plan/refine. */
export type StreamEvent =
  | {
      type: "agent_start";
      agent: AgentName;
      revision: number;
      status: string;
      areas?: CritiqueArea[];
    }
  | {
      type: "agent_done";
      agent: AgentName;
      revision: number;
      status: string;
      isDemoMode?: boolean;
    }
  | {
      type: "critique";
      revision: number;
      issues: CritiqueIssue[];
      approved: boolean;
      /** True when the flagged areas are being sent back to Workhorse for another revision. */
      sentBack: boolean;
      summary: string;
    }
  | {
      type: "revision";
      revision: number;
      fixedAreas: CritiqueArea[];
    }
  | {
      type: "complete";
      plan: FinalPlan;
      cached: boolean;
    }
  | {
      type: "error";
      message: string;
    };
