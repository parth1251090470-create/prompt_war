import { type NextRequest, NextResponse } from "next/server";
import { RefineRequestSchema } from "@/lib/schemas/event";
import { RefinementNotApplicableError, runRefinement } from "@/lib/agents/graph";
import {
  createPlanStream,
  rateLimitResponse,
  readJsonBody,
  rejectUntrustedRequest,
} from "@/lib/server/planStream";

/** The agents need Node.js APIs (crypto, streams), not the Edge runtime. */
export const runtime = "nodejs";
/** Seconds a refinement may run; the live LLM budget leaves room for the Demo Mode fallback. */
export const maxDuration = 60;

const GENERIC_REFINE_ERROR =
  "We couldn't apply that change right now. Your current plan is unchanged; please try again in a moment.";

/** Upper bound for the request body: a full plan is well under this. */
const MAX_BODY_BYTES = 200_000;

/**
 * POST /api/plan/refine
 * "Refine with AI": applies a change request to an existing plan. Mastermind routes the
 * request, Workhorse edits the affected sections and Devil's Advocate reviews the result,
 * streamed over SSE like /api/plan. Refinements are not cached.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const untrusted = rejectUntrustedRequest(req);
  if (untrusted) return untrusted;

  const limited = await rateLimitResponse(
    req,
    "Rate limit exceeded. Please wait before refining again."
  );
  if (limited) return limited;

  const read = await readJsonBody(req, MAX_BODY_BYTES);
  if (!read.ok) return read.response;

  const parsed = RefineRequestSchema.safeParse(read.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    const planOutdated = parsed.error.issues.some(
      (issue) => issue.path[0] === "plan" && issue.path[2] === "date"
    );
    return NextResponse.json(
      {
        error: planOutdated
          ? "This plan's event date has passed, so it can no longer be refined."
          : (fieldErrors.instruction?.[0] ?? "Validation failed."),
        fieldErrors,
      },
      { status: 400 }
    );
  }

  const { plan, instruction } = parsed.data;

  return createPlanStream(req, {
    logLabel: "api/plan/refine",
    errorMessage: (err) =>
      err instanceof RefinementNotApplicableError
        ? `No change was made: ${err.reason}`
        : GENERIC_REFINE_ERROR,
    run: async (send, signal) => {
      const refined = await runRefinement(plan, instruction, { emit: send, signal });
      send({ type: "complete", plan: refined, cached: false });
    },
  });
}
