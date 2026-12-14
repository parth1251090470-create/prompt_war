import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import type { StreamEvent } from "@/lib/schemas/event";
import { consumeRateLimit } from "@/lib/security/sharedRateLimit";
import { getClientIp } from "@/lib/security/clientIp";
import { logger } from "@/lib/logger";

function encodeSse(event: StreamEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

/** Requests per client address and window for the planning routes (each run costs LLM quota). */
const RATE_LIMIT = { requests: 10, windowMs: 60_000 } as const;

/** Hosts this request may come from: the one it was sent to, and the proxy's original host. */
function allowedHosts(req: Request): Set<string> {
  const hosts = new Set([new URL(req.url).host]);
  const forwarded = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = req.headers.get("host")?.trim();
  if (forwarded) hosts.add(forwarded);
  if (host) hosts.add(host);
  return hosts;
}

function isCrossSite(req: Request): boolean {
  // Browsers mark every request with where it came from; another site's page is "cross-site".
  if (req.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return !allowedHosts(req).has(new URL(origin).host);
  } catch {
    return true;
  }
}

/**
 * Rejects requests the planner's own page would never send: a body that is not JSON
 * (415), or a request from another website (403). The second stops other sites from
 * spending this app's LLM quota through their visitors' browsers. Returns the response
 * to send, or null when the request may go ahead.
 */
export function rejectUntrustedRequest(req: Request): NextResponse | null {
  const contentType = req.headers.get("content-type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(contentType)) {
    return NextResponse.json(
      { error: "Send the request body as application/json." },
      { status: 415 }
    );
  }
  if (isCrossSite(req)) {
    return NextResponse.json({ error: "Cross-site requests are not allowed." }, { status: 403 });
  }
  return null;
}

/**
 * Per-IP rate limit shared by the planning routes. Returns the 429 response to send, or
 * null when the request may go ahead.
 */
export async function rateLimitResponse(
  req: NextRequest,
  message: string
): Promise<NextResponse | null> {
  const rate = await consumeRateLimit(
    getClientIp(req.headers),
    RATE_LIMIT.requests,
    RATE_LIMIT.windowMs
  );
  if (rate.allowed) return null;
  const retryAfterSec = Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000));
  return NextResponse.json(
    { error: message },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
  );
}

/**
 * Reads a JSON body of at most maxBytes, or returns the response to send (413 when too
 * large, 400 when not JSON). The limit is enforced while reading, so it also holds for
 * chunked uploads that send no Content-Length.
 */
export async function readJsonBody(
  req: NextRequest,
  maxBytes: number
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const tooLarge = () => ({
    ok: false as const,
    response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }),
  });
  const invalid = () => ({
    ok: false as const,
    response: NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 }),
  });

  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return tooLarge();
  if (!req.body) return invalid();

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return tooLarge();
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return invalid();
  }
}

/** What a streaming API route does: run the agents, and describe a failure to the client. */
export interface PlanStreamHandlers {
  /** Runs the agents; every event passed to emit is streamed to the client. */
  run: (emit: (event: StreamEvent) => void, signal: AbortSignal) => Promise<void>;
  /** Message sent to the client when run throws; the details are only logged. */
  errorMessage: (err: unknown) => string;
  logLabel: string;
}

/**
 * Streams agent events to the client over Server-Sent Events. The run is aborted (with
 * its LLM requests) when the client disconnects, and the stream is closed exactly once.
 */
export function createPlanStream(req: NextRequest, handlers: PlanStreamHandlers): Response {
  const abort = new AbortController();
  const onClientAbort = () => abort.abort(new Error("Client disconnected."));
  req.signal.addEventListener("abort", onClientAbort, { once: true });
  let streamOpen = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) => {
        if (!streamOpen) return;
        controller.enqueue(encodeSse(event));
      };

      try {
        await handlers.run(send, abort.signal);
      } catch (err) {
        if (!abort.signal.aborted) {
          logger.error(handlers.logLabel, "Failed.", err);
          send({ type: "error", message: handlers.errorMessage(err) });
        }
      } finally {
        req.signal.removeEventListener("abort", onClientAbort);
        if (streamOpen) {
          streamOpen = false;
          controller.close();
        }
      }
    },
    cancel() {
      streamOpen = false;
      abort.abort(new Error("Client disconnected."));
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
