import { LlmTimeoutError } from "@/lib/agents/llmErrors";

/** The error an aborted signal carries, or a generic one. */
export function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error("Request aborted.");
}

/**
 * Runs one request with its own time window, linked to the caller's abort signal.
 * The window is aborted (cancelling the HTTP request) when it elapses.
 */
export async function runWithinWindow<T>(
  task: (signal: AbortSignal) => Promise<T>,
  windowMs: number,
  outerSignal?: AbortSignal
): Promise<T> {
  if (outerSignal?.aborted) throw abortReason(outerSignal);

  const controller = new AbortController();
  const timeoutError = new LlmTimeoutError(`LLM request timed out after ${windowMs}ms`);
  const onOuterAbort = () => controller.abort(abortReason(outerSignal as AbortSignal));
  outerSignal?.addEventListener("abort", onOuterAbort, { once: true });
  const timer = setTimeout(() => controller.abort(timeoutError), windowMs);

  try {
    return await new Promise<T>((resolve, reject) => {
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
        once: true,
      });
      task(controller.signal).then(resolve, reject);
    });
  } catch (err) {
    // Surface the reason we aborted with rather than the SDK's generic abort error.
    if (controller.signal.aborted) throw controller.signal.reason;
    throw err;
  } finally {
    clearTimeout(timer);
    outerSignal?.removeEventListener("abort", onOuterAbort);
  }
}

/** Waits `ms`, rejecting early if the signal aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal));
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
