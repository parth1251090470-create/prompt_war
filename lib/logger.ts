/**
 * Server log lines in one format: "[scope] message (ErrorName: detail)".
 * Only an error's name and message are written, never the error object itself, whose
 * request details could include headers.
 */

type LogLevel = "warn" | "error";

/** A short, safe description of whatever was thrown. */
export function describeError(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return typeof err === "string" ? err : "Unknown error";
}

function write(level: LogLevel, scope: string, message: string, err?: unknown): void {
  const tagged = `[${scope}] ${message}`;
  const line = err === undefined ? tagged : `${tagged} (${describeError(err)})`;
  if (level === "warn") console.warn(line);
  else console.error(line);
}

/** Logs to the server console with a scope tag, e.g. logger.warn("llm", "Switching model"). */
export const logger = {
  warn: (scope: string, message: string, err?: unknown) => write("warn", scope, message, err),
  error: (scope: string, message: string, err?: unknown) => write("error", scope, message, err),
};
