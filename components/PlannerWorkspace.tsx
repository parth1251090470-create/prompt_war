"use client";

import dynamic from "next/dynamic";
import { useEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { EventInput, FinalPlan, StreamEvent } from "@/lib/schemas/event";
import EventForm from "@/components/EventForm";
import AgentTrioStage from "@/components/AgentTrioStage";
import PlannerHero from "@/components/PlannerHero";
import PlanOverview from "@/components/PlanOverview";
import ExportToolbar from "@/components/ExportToolbar";
import RefinePanel from "@/components/RefinePanel";
import ScheduleTimeline from "@/components/ScheduleTimeline";
import VendorMessagesPanel from "@/components/VendorMessagesPanel";
import BudgetSplit from "@/components/BudgetSplit";
import ChecklistSection from "@/components/ChecklistSection";
import DevilsAdvocatePanel from "@/components/DevilsAdvocatePanel";
import { triggerAgentRipple } from "@/components/PondRippleCanvas";
import { agentRunReducer, INITIAL_RUN_STATE } from "@/lib/client/agentRun";
import { postAndStreamEvents } from "@/lib/client/sseStream";
import {
  carryOverChecklistProgress,
  clearLastPlan,
  getPlanId,
  saveLastPlan,
} from "@/lib/planStorage";
import { useSavedPlan } from "@/lib/usePlanStorage";

const PondRippleCanvas = dynamic(() => import("@/components/PondRippleCanvas"), {
  ssr: false,
});

/** Animates a view change with the View Transitions API where it exists and motion is allowed. */
function runWithViewTransition(update: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof doc.startViewTransition === "function" && !reduceMotion) {
    doc.startViewTransition(() => flushSync(update));
  } else {
    update();
  }
}

/** Background ripple feedback for an event from the agents. */
function rippleFor(event: StreamEvent): void {
  if (event.type === "agent_start") triggerAgentRipple(event.agent);
  if (event.type === "critique") triggerAgentRipple("devils_advocate", !event.approved);
}

/**
 * The planner page: event brief form, then the live planning room and the finished plan.
 * Until a new plan is started, it reopens the last plan saved in this browser.
 */
export default function PlannerWorkspace() {
  const [view, setView] = useState<"form" | "results">("form");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [run, dispatchRun] = useReducer(agentRunReducer, INITIAL_RUN_STATE);
  const [plan, setPlan] = useState<FinalPlan | null>(null);
  const [hasStartedPlan, setHasStartedPlan] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  // The plan a running refinement started from; null while a new plan is generated.
  const refineBaseRef = useRef<FinalPlan | null>(null);

  const savedPlan = useSavedPlan();
  const isRestored = !hasStartedPlan && savedPlan !== null;
  const displayedPlan = isRestored ? savedPlan : plan;
  const displayedView = isRestored ? "results" : view;
  const displayedDemoMode = isRestored ? savedPlan.isDemoMode : run.isDemoMode;

  // Cancel an in-flight request if the workspace unmounts.
  useEffect(() => () => requestRef.current?.abort(), []);

  // When the user switches between the form and the results, move keyboard and screen
  // reader focus to the top of the new view (not on first load, which keeps the page's
  // natural focus order).
  const viewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const previousViewRef = useRef(displayedView);
  useEffect(() => {
    if (previousViewRef.current === displayedView) return;
    previousViewRef.current = displayedView;
    viewHeadingRef.current?.focus({ preventScroll: false });
  }, [displayedView]);

  /** Cancels any running request and returns a controller for a new one. */
  const startRequest = (refineBase: FinalPlan | null): AbortController => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    refineBaseRef.current = refineBase;
    return controller;
  };

  /** Clears the request if it is still the current one; returns whether it was. */
  const finishRequest = (controller: AbortController): boolean => {
    if (requestRef.current !== controller) return false;
    requestRef.current = null;
    refineBaseRef.current = null;
    return true;
  };

  const handleStreamEvent = (event: StreamEvent) => {
    const refineBase = refineBaseRef.current;
    rippleFor(event);
    dispatchRun({ type: "event", event, isRefinement: refineBase !== null });

    if (event.type === "complete") {
      if (refineBase) carryOverChecklistProgress(refineBase, event.plan);
      setPlan(event.plan);
      saveLastPlan(event.plan);
    } else if (event.type === "error") {
      // A failed refinement keeps the current plan; the error shows in the refine panel.
      if (refineBase) setRefineError(event.message);
      else setErrorMessage(event.message);
    }
  };

  const handleReset = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    refineBaseRef.current = null;
    setIsSubmitting(false);
    setIsRefining(false);
    setRefineError(null);
    clearLastPlan();
    runWithViewTransition(() => {
      setView("form");
      setPlan(null);
      setErrorMessage(null);
      dispatchRun({ type: "reset" });
    });
  };

  const handleSubmit = async (input: EventInput) => {
    const controller = startRequest(null);
    setIsSubmitting(true);
    setIsRefining(false);
    setRefineError(null);
    setErrorMessage(null);
    setPlan(null);
    setHasStartedPlan(true);
    dispatchRun({ type: "reset" });
    runWithViewTransition(() => setView("results"));

    try {
      await postAndStreamEvents("/api/plan", input, controller.signal, handleStreamEvent);
    } catch (err) {
      // A newer request or a reset cancelled this one: nothing to report.
      if (controller.signal.aborted) return;
      setErrorMessage(err instanceof Error ? err.message : "Failed to generate event plan.");
    } finally {
      if (finishRequest(controller)) setIsSubmitting(false);
    }
  };

  const handleRefine = async (instruction: string): Promise<boolean> => {
    const base = displayedPlan;
    if (!base) return false;
    const controller = startRequest(base);
    setIsRefining(true);
    setRefineError(null);
    setErrorMessage(null);
    setHasStartedPlan(true);
    setPlan(base);
    setView("results");
    dispatchRun({
      type: "reset",
      isDemoMode: base.isDemoMode,
      announcement: "Refining the plan with your change.",
    });

    try {
      return await postAndStreamEvents(
        "/api/plan/refine",
        { plan: base, instruction },
        controller.signal,
        handleStreamEvent
      );
    } catch (err) {
      if (controller.signal.aborted) return false;
      setRefineError(err instanceof Error ? err.message : "Failed to refine the plan.");
      return false;
    } finally {
      if (finishRequest(controller)) setIsRefining(false);
    }
  };

  return (
    <>
      <PondRippleCanvas />

      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        {displayedView === "form" ? (
          <>
            <PlannerHero headingRef={viewHeadingRef} />
            <section aria-label="Event brief form" className="reveal-stagger reveal-delay-3">
              <EventForm onSubmit={handleSubmit} isSubmitting={isSubmitting} />
            </section>
          </>
        ) : (
          <div className="space-y-8">
            <h1 ref={viewHeadingRef} tabIndex={-1} className="sr-only">
              Your event plan from The Agent Trio
            </h1>
            {isRestored ? (
              <div
                role="status"
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-pond/20 bg-pond/[0.06] px-5 py-4 text-sm text-ink/80"
              >
                <span className="pill pill-solid-teal">Saved plan</span>
                <p>
                  Reopened your last plan from this browser, with your checklist progress.
                  {displayedDemoMode ? " It was produced in Demo Mode." : ""}
                </p>
              </div>
            ) : (
              <AgentTrioStage
                agents={run.agents}
                activeRevision={run.activeRevision}
                trail={run.trail}
                milestoneAnnouncement={run.announcement}
                isDemoMode={displayedDemoMode}
                isCached={run.isCached}
              />
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-2xl border border-flame/40 bg-flame/[0.07] p-5 text-sm text-ink/85"
              >
                <h2 className="font-display text-xl text-alert">The planning run stopped</h2>
                <p className="mt-1">{errorMessage}</p>
                <button type="button" onClick={handleReset} className="btn btn-ghost mt-4">
                  <span aria-hidden="true">←</span> Back to the brief
                </button>
              </div>
            )}

            {displayedPlan && (
              <PlanSections
                plan={displayedPlan}
                onReset={handleReset}
                onRefine={handleRefine}
                isRefining={isRefining}
                refineError={refineError}
                refineDisabled={isSubmitting}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}

interface PlanSectionsProps {
  plan: FinalPlan;
  onReset: () => void;
  onRefine: (instruction: string) => Promise<boolean>;
  isRefining: boolean;
  refineError: string | null;
  refineDisabled: boolean;
}

/** The finished plan: overview, refine box, then the four plan sections. */
function PlanSections({
  plan,
  onReset,
  onRefine,
  isRefining,
  refineError,
  refineDisabled,
}: PlanSectionsProps) {
  const planId = getPlanId(plan);
  return (
    <div className="space-y-6">
      <PlanOverview
        plan={plan}
        actions={<ExportToolbar plan={plan} planId={planId} onReset={onReset} />}
      />
      <RefinePanel
        onRefine={onRefine}
        isRefining={isRefining}
        error={refineError}
        history={plan.refinements}
        disabled={refineDisabled}
      />
      <ScheduleTimeline slots={plan.schedule} />
      <BudgetSplit
        budget={plan.budget}
        totalBudget={plan.input.budget}
        currency={plan.input.currency}
        guests={plan.input.guests}
      />
      <ChecklistSection items={plan.checklist} eventDate={plan.input.date} planId={planId} />
      <DevilsAdvocatePanel
        revisions={plan.revisions}
        summary={plan.devilAdvocateSummary}
        approved={plan.approved}
        unresolvedIssues={plan.unresolvedIssues}
      />
      <VendorMessagesPanel plan={plan} />
    </div>
  );
}
