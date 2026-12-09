/**
 * Strips ASCII control characters, zero-width characters, and normalizes whitespace
 * to defend against prompt injection and malformed payloads.
 */
export function stripControlChars(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Sanitizes free-form user text, caps its length, and escapes angle brackets
 * so it cannot break out of XML prompt delimiters.
 */
export function sanitizeUserText(input: string, maxLength = 80): string {
  const cleaned = stripControlChars(input);
  const capped = cleaned.slice(0, maxLength).trim();
  return capped.replace(/[<>]/g, "");
}

/**
 * Wraps untrusted user-supplied text in explicit XML delimiters
 * so LLM prompts treat it strictly as data.
 */
export function delimitUserText(label: string, value: string, maxLength = 80): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeValue = sanitizeUserText(value, maxLength);
  return `<user_data field="${safeLabel}">${safeValue}</user_data>`;
}
