import { type NextRequest, NextResponse } from "next/server";
import { EventInputSchema, type StreamEvent } from "@/lib/schemas/event";
import { computePlanCacheKey, getCachedPlan, setCachedPlan } from "@/lib/cache/planCache";
import { runAgentTrioGraph } from "@/lib/agents/graph";
import { hasGroqApiKey } from "@/lib/agents/llm";
import {
  createPlanStream,
  rateLimitResponse,
  readJsonBody,
  rejectUntrustedRequest,
} from "@/lib/server/planStream";

/** The agents need Node.js APIs (crypto, streams), not the Edge runtime. */
export const runtime = "nodejs";
/** Seconds a plan may run; the live LLM budget leaves room for the Demo Mode fallback. */
export const maxDuration = 60;

const GENERIC_PLAN_ERROR = "We couldn't finish this plan. Please try again in a moment.";

/** An event brief is well under 1 KB. */
const MAX_BODY_BYTES = 16_000;

/**
 * POST /api/plan
 * Validates input, enforces per-IP rate limiting, checks SHA-256 input cache,
 * and streams The Agent Trio LangGraph execution over SSE.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const untrusted = rejectUntrustedRequest(req);
  if (untrusted) return untrusted;

  const limited = await rateLimitResponse(
    req,
    "Rate limit exceeded. Please wait before generating another plan."
  );
  if (limited) return limited;

  const read = await readJsonBody(req, MAX_BODY_BYTES);
  if (!read.ok) return read.response;

  const parsed = EventInputSchema.safeParse(read.body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const cacheKey = computePlanCacheKey(input);
  const cached = getCachedPlan(cacheKey);

  return createPlanStream(req, {
    logLabel: "api/plan",
    errorMessage: () => GENERIC_PLAN_ERROR,
    run: async (send, signal) => {
      if (cached) {
        for (const evt of cached.events) {
          send(evt.type === "complete" ? { ...evt, cached: true } : evt);
        }
        return;
      }

      const recordedEvents: StreamEvent[] = [];
      const emitAndRecord = (event: StreamEvent) => {
        recordedEvents.push(event);
        send(event);
      };

      const plan = await runAgentTrioGraph(input, { emit: emitAndRecord, signal });
      const completeEvent: StreamEvent = { type: "complete", plan, cached: false };
      recordedEvents.push(completeEvent);

      // A Demo Mode plan produced because the live LLM failed is not what this input
      // should return next time, so only cache plans from the intended mode.
      const fellBackToDemo = plan.isDemoMode && hasGroqApiKey();
      if (!fellBackToDemo) {
        setCachedPlan(cacheKey, plan, recordedEvents);
      }
      send(completeEvent);
    },
  });
}
