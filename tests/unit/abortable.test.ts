import { describe, expect, it } from "vitest";
import { abortReason, runWithinWindow, sleep } from "@/lib/agents/abortable";
import { LlmTimeoutError } from "@/lib/agents/llmErrors";

describe("abortable helpers", () => {
  it("uses the signal's own error as the abort reason, or a generic one", () => {
    const withReason = new AbortController();
    withReason.abort(new Error("gone"));
    expect(abortReason(withReason.signal).message).toBe("gone");
    const withoutError = new AbortController();
    withoutError.abort("just a string");
    expect(abortReason(withoutError.signal).message).toBe("Request aborted.");
  });

  it("sleeps, and stops early when aborted", async () => {
    await expect(sleep(1)).resolves.toBeUndefined();
    const controller = new AbortController();
    const pending = sleep(10_000, controller.signal);
    controller.abort(new Error("stop"));
    await expect(pending).rejects.toThrow("stop");
    await expect(sleep(5, controller.signal)).rejects.toThrow("stop");
  });

  it("times a request out, or passes the caller's abort through", async () => {
    await expect(runWithinWindow(() => new Promise(() => {}), 5)).rejects.toBeInstanceOf(
      LlmTimeoutError
    );
    const controller = new AbortController();
    const pending = runWithinWindow(() => new Promise(() => {}), 10_000, controller.signal);
    controller.abort(new Error("client left"));
    await expect(pending).rejects.toThrow("client left");
    await expect(runWithinWindow(async () => "ok", 100)).resolves.toBe("ok");
  });
});
