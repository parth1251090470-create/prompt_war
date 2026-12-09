import type { StreamEvent } from "@/lib/schemas/event";

const DATA_PREFIX = "data: ";

/** Extracts the JSON payload of one SSE message ("data: {...}"). */
export function parseSseMessage(message: string): StreamEvent | null {
  const line = message.split("\n").find((l) => l.startsWith(DATA_PREFIX));
  if (!line) return null;
  const json = line.slice(DATA_PREFIX.length).trim();
  return json ? (JSON.parse(json) as StreamEvent) : null;
}

/**
 * POSTs JSON to a planning route and passes each Server-Sent Event to `onEvent`.
 * Resolves true when a plan arrived, false when the server reported an error; throws
 * when the request fails or the stream ends without a final event.
 */
export async function postAndStreamEvents(
  url: string,
  body: unknown,
  signal: AbortSignal,
  onEvent: (event: StreamEvent) => void
): Promise<boolean> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || `Request failed with status ${response.status}.`);
  }
  if (!response.body) throw new Error("Streaming response body was empty.");

  // An object, so TypeScript sees the update made inside the callback.
  const outcome: { final: "complete" | "error" | null } = { final: null };
  const dispatch = (message: string) => {
    const event = parseSseMessage(message);
    if (!event) return;
    if (event.type === "complete" || event.type === "error") outcome.final = event.type;
    onEvent(event);
  };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const messages = buffer.split("\n\n");
    buffer = messages.pop() ?? "";
    messages.forEach(dispatch);
  }
  buffer += decoder.decode();
  if (buffer.trim()) dispatch(buffer);

  if (!outcome.final) {
    throw new Error("The connection closed before the agents finished. Please try again.");
  }
  return outcome.final === "complete";
}
