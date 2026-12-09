import { z } from "zod";

/** Extracts and repairs JSON from a raw LLM response (code fences, prose, trailing commas). */
export function repairAndParseJson<T>(raw: string, schema: z.ZodType<T>): T {
  const fencedMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1] : raw;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  const sliced =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;

  // Remove trailing commas before closing braces/brackets.
  const cleaned = sliced.replace(/,\s*([}\]])/g, "$1").trim();
  const parsed: unknown = JSON.parse(cleaned);
  return schema.parse(parsed);
}

/**
 * System prompt for the raw-text fallback: the model must see the exact JSON Schema,
 * otherwise it has to guess field names and the repaired output fails validation again.
 */
export function buildRepairSystemPrompt(system: string, schema: z.ZodType): string {
  return [
    system,
    "Respond with ONLY one JSON object, no prose and no code fences.",
    `It must validate against this JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema, { io: "input" }))}`,
  ].join("\n");
}
