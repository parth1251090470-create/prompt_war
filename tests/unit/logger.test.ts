import { afterEach, describe, expect, it, vi } from "vitest";
import { describeError, logger } from "@/lib/logger";

describe("logger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("tags each line with its scope and adds only the error's name and message", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logger.warn("llm", "Switching model");
    logger.error("plan", "Failed.", new TypeError("bad input"));
    expect(warn).toHaveBeenCalledWith("[llm] Switching model");
    expect(error).toHaveBeenCalledWith("[plan] Failed. (TypeError: bad input)");
  });

  it("describes anything that was thrown without dumping objects", () => {
    expect(describeError(new Error("boom"))).toBe("Error: boom");
    expect(describeError("plain text")).toBe("plain text");
    expect(describeError({ headers: { authorization: "secret" } })).toBe("Unknown error");
  });
});
