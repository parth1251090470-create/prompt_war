import {
  BudgetOutputSchema,
  ChecklistOutputSchema,
  type CritiqueArea,
  ScheduleOutputSchema,
  type TaskAssignment,
} from "@/lib/schemas/event";
import { buildBudgetPrompt, buildChecklistPrompt, buildSchedulePrompt } from "@/lib/agents/prompts";
import type { AgentModelRole } from "@/lib/agents/models";
import { ALL_AREAS, type GraphStateType, type GraphUpdate } from "@/lib/agents/graphState";
import { ensureUniqueChecklistIds } from "@/lib/agents/critique";
import { callOptions, TEMPERATURE, type NodeContext } from "@/lib/agents/nodeContext";

function workhorseStartStatus(ctx: NodeContext, revision: number, areas: CritiqueArea[]): string {
  if (ctx.refine && revision === 0) return `Applying your change to ${areas.join(", ")}...`;
  if (revision === 0) return "Drafting schedule, budget split, and checklist in parallel...";
  return `Revision ${revision}: fixing ${areas.join(", ")}...`;
}

/**
 * Workhorse: drafts (or fixes) only the affected sections, in parallel. Each section
 * sees its current draft and the issues raised against it.
 */
export function createWorkhorseNode(ctx: NodeContext) {
  return async (state: GraphStateType): Promise<GraphUpdate> => {
    const areas = state.affectedAreas.length > 0 ? state.affectedAreas : [...ALL_AREAS];
    ctx.emit({
      type: "agent_start",
      agent: "workhorse",
      revision: state.revisions,
      areas,
      status: workhorseStartStatus(ctx, state.revisions, areas),
    });

    const issuesFor = (area: CritiqueArea) => state.issues.filter((i) => i.area === area);
    const taskFor = (area: TaskAssignment["area"]) => state.tasks.find((t) => t.area === area);
    const options = (role: AgentModelRole) => callOptions(ctx, role, TEMPERATURE.workhorse);

    const [schedule, budget, checklist] = await Promise.all([
      areas.includes("schedule")
        ? ctx.invoker
            .invokeStructured(
              ScheduleOutputSchema,
              buildSchedulePrompt(
                state.input,
                taskFor("schedule"),
                issuesFor("schedule"),
                state.schedule.length > 0 ? state.schedule : undefined
              ),
              options("schedule")
            )
            .then((res) => res.slots)
        : state.schedule,
      areas.includes("budget")
        ? ctx.invoker.invokeStructured(
            BudgetOutputSchema,
            buildBudgetPrompt(
              state.input,
              taskFor("budget"),
              issuesFor("budget"),
              state.budget.items.length > 0 ? state.budget : undefined
            ),
            options("budget")
          )
        : state.budget,
      areas.includes("checklist")
        ? ctx.invoker
            .invokeStructured(
              ChecklistOutputSchema,
              buildChecklistPrompt(
                state.input,
                taskFor("checklist"),
                issuesFor("checklist"),
                state.checklist.length > 0 ? state.checklist : undefined
              ),
              options("checklist")
            )
            .then((res) => ensureUniqueChecklistIds(res.items))
        : state.checklist,
    ]);

    ctx.emit({
      type: "agent_done",
      agent: "workhorse",
      revision: state.revisions,
      status: `Completed ${areas.join(", ")}.`,
      isDemoMode: ctx.isDemoMode,
    });
    return { schedule, budget, checklist };
  };
}
