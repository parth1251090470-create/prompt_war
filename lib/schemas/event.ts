/**
 * Every schema and type shared by the browser, the API and the agents, in one import:
 * - eventInput: the brief the user fills in,
 * - agentOutputs: what each agent must return,
 * - plan: the finished plan and change requests,
 * - stream: the Server-Sent Events of a planning run.
 */
export * from "@/lib/schemas/eventInput";
export * from "@/lib/schemas/agentOutputs";
export * from "@/lib/schemas/plan";
export * from "@/lib/schemas/stream";
