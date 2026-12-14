<div align="center">

# The Agent Trio

### An AI event planner whose three agents plan, check and fix their own work

Give it an event, date, budget and guest count. **Mastermind** breaks the brief down, **Workhorse** builds the schedule, budget split and checklist in parallel, and **Devil's Advocate** hunts for mistakes and sends flawed work back to be fixed before you see it.

[![CI](https://github.com/parthdahiphale6363-ui/Prompt_Warx_Syntax-squad/actions/workflows/ci.yml/badge.svg)](https://github.com/parthdahiphale6363-ui/Prompt_Warx_Syntax-squad/actions/workflows/ci.yml)
[![CodeQL](https://github.com/parthdahiphale6363-ui/Prompt_Warx_Syntax-squad/actions/workflows/codeql.yml/badge.svg)](https://github.com/parthdahiphale6363-ui/Prompt_Warx_Syntax-squad/actions/workflows/codeql.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-agents-1C3C3C?logo=langchain)
![Tests](https://img.shields.io/badge/tests-212%20passing-2ea44f)
![Coverage](https://img.shields.io/badge/coverage-98.7%25%20lines-2ea44f)
![WCAG](https://img.shields.io/badge/WCAG%202.2-AA-005a9c)

<img src="docs/screenshots/brief-form.png" alt="The brief form: pick an event type, date, budget and guest count" width="900" />

</div>

---

## Contents

- [Screenshots](#screenshots)
- [What it does for you](#what-it-does-for-you)
- [Problem statement coverage](#problem-statement-coverage)
- [Agent architecture](#agent-architecture)
- [Quick start](#running-the-project)
- [Testing](#testing)
- [Code quality](#code-quality)
- [Project structure](#project-structure)
- [Environment variables](#environment-variables)
- [Security](#security--operational-notes)

## Screenshots

| Live planning room                                                                                    | Budget allocation                                                                     | Mobile                                                             |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| <img src="docs/screenshots/planning-room.png" alt="The three agents working, with a verified plan" /> | <img src="docs/screenshots/budget.png" alt="Budget split with contingency reserve" /> | <img src="docs/screenshots/mobile.png" alt="Planner on a phone" /> |

## Tech stack

| Layer     | Tools                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------- |
| App       | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4                                              |
| Agents    | LangGraph `StateGraph` with a conditional send-back edge, LangChain structured output, Zod 4 schemas      |
| Models    | Groq (`gpt-oss-120b`, `gpt-oss-20b`, `qwen3`) with automatic fallback to Google Gemini on rate limits     |
| Streaming | Server-Sent Events from the route handlers to the live planning room                                      |
| Quality   | Vitest, React Testing Library, Playwright, axe-core, ESLint, Prettier, GitHub Actions, CodeQL, Dependabot |

## What it does for you

- **Full brief**: event type, date, budget, currency, guest count, guest arrival time, city or venue, and special requirements (dietary needs, accessibility, theme, "no alcohol", …). The agents plan around all of them.
- **Schedule anchored to your time**: setup starts before guests arrive and the timeline follows your arrival time, including events that run past midnight.
- **Real deadlines**: every checklist task gets a due date counted back from the event. Tasks are sorted by deadline and flagged **Overdue**, **Due today** or **Due soon**.
- **Progress that persists**: ticked tasks and your last plan are kept in this browser, so a reload brings them back.
- **Calendar export**: **Add to calendar (.ics)** puts every task on its due date and every schedule slot at its time, with the venue as location. It works in Google Calendar, Outlook and Apple Calendar.
- **Refine with AI**: after a plan is ready, describe a change in plain words ("we now expect 150 guests", "cut the budget by 15%", "move dinner later"). Mastermind works out which sections it affects and updates the brief if needed, Workhorse edits only those sections (seeing the current draft, so what was right is kept), and Devil's Advocate reviews the result with the same send-back loop. Applied changes are listed, and ticked tasks that did not change stay ticked.
- **Text / JSON export** and copy to clipboard.
- **Stress test preset**: **Load stress test** fills a fixed brief designed to trigger budget, schedule, and essential-item checks so you can demo the send-back loop in one click.
- **Before → After diff & health score**: Section 04 shows a compact Before → After summary per flagged section (with expandable issue details), and the overview displays a deterministic `0–100` plan health score badge.
- **Vendor outreach templates**: deterministic inquiry drafts for Caterer, Venue, and Decorator & AV with Copy and WhatsApp share links built strictly from your brief and budget lines.
- **Honest approval**: a plan that still has open issues after two revisions is marked **Needs review** and lists them.

## Problem statement coverage

| The brief asks for                                          | How it is met                                                                                                                                                              | Code                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Mastermind** that breaks the event down                   | Decomposes the brief into bounded task assignments (venue/timing, schedule, budget, checklist); on a change request it decides which sections the change affects           | `createMastermindNode` in `lib/agents/mastermindNode.ts`                                                             |
| **Workhorse** that does the work                            | Drafts the schedule, budget split and checklist **in parallel**, each against a strict Zod schema; on a revision it gets its current draft and fixes only what was flagged | `createWorkhorseNode` in `lib/agents/workhorseNode.ts`                                                               |
| **Devil's Advocate** that critiques and **sends work back** | Runs deterministic code guardrails plus an adversarial LLM review; flawed sections go back to Workhorse through a LangGraph conditional edge, up to 2 revisions            | `createDevilsAdvocateNode` in `lib/agents/devilsAdvocateNode.ts`, `routeAfterCritique` in `lib/agents/graphState.ts` |
| A **schedule**                                              | Time-anchored run of show from setup to wrap-up, overlap-checked, exportable to any calendar                                                                               | `lib/validators/schedule.ts`, `lib/export/ics.ts`                                                                    |
| A **budget split**                                          | Category allocation with rationale, contingency reserve and per-guest cost, checked to never exceed the budget                                                             | `lib/validators/budget.ts`                                                                                           |
| A **checklist**                                             | Guest-scaled tasks with real due dates, essentials verified (food, seating, venue, safety), progress saved                                                                 | `lib/validators/checklist.ts`, `lib/planStorage.ts`                                                                  |
| Visible collaboration                                       | Every agent step streams live to the planning room over SSE, with the full send-back trail                                                                                 | `lib/server/planStream.ts`, `components/AgentTrioStage.tsx`                                                          |

---

## Agent Architecture

```mermaid
flowchart LR
    START((Start)) --> MM[Mastermind Node<br/>Constraint Decomposition]
    MM --> WH[Workhorse Node<br/>Parallel: Schedule, Budget, Checklist]
    WH --> VAL[Deterministic Code Guardrails<br/>Budget / Schedule / Checklist / Requirements]
    VAL --> DA[Devil's Advocate Node<br/>Adversarial Audit]
    DA -->|issues > 0 AND revisions run < 2| WH
    DA -->|approved, OR 2 revisions run, OR no actionable issues| END((Finish))
```

### How the Send-Back Loop Works

1. **Mastermind** parses the sanitized brief (`eventType`, `date`, `budget`, `currency`, `guests`, `startTime`, `location`, `requirements`) and emits 4 bounded task assignments.
2. **Workhorse** executes the `schedule`, `budget`, and `checklist` tasks in parallel (`Promise.all`) using `withStructuredOutput` + Zod schemas (with a JSON-repair fallback).
3. **Deterministic Code Guardrails** run before/alongside **Devil's Advocate**:
   - `validateBudget`: enforces `sum <= totalBudget` (flagging exact overspend), checks for underuse (`< 80%`, the same floor the Workhorse prompt uses), requires a `>= 5%` contingency reserve, and flags any single non-core category above `65%`.
   - `validateSchedule`: detects overlapping slots (supporting midnight-crossing schedules) and enforces a `<= 24h` event window.
   - `validateChecklist`: verifies food, seating, venue/logistics, safety (for `>= 50` guests), guest-scaled quantity hints, and that no deadline is already in the past.
   - `validateRequirements`: conservative keyword/synonym check verifying that special requirements (e.g. vegan, wheelchair access, no alcohol, rain backup) appear in the checklist or budget.
4. **Conditional Edge**: If Devil's Advocate or any deterministic guardrail flags issues, **only the affected sections** are sent back to Workhorse with explicit `fix_instruction`s, for up to **2 revisions**. Every step streams live to the client via SSE (`/api/plan`).
5. **Refinement** (`POST /api/plan/refine`): a change request starts the same graph from the existing plan. Mastermind routes it (`RefineRoutingSchema`), the affected sections go to Workhorse as fix instructions, and Devil's Advocate reviews as usual. A failed refinement leaves the current plan unchanged.
6. **Approval**: The final plan carries `approved` and `unresolvedIssues`. If issues are still open after the second revision, the plan is returned marked **Needs Review**, with those issues listed, instead of being shown as verified.

---

## Running the Project

Requires **Node.js 22+** (CI uses 22) and npm.

```bash
npm install
cp .env.example .env.local     # optional: add GROQ_API_KEY for live AI agents
npm run dev                    # http://localhost:3000
```

Without `GROQ_API_KEY` the app runs in deterministic **Demo Mode** (no network calls), which still shows a real send-back revision.

Production build:

```bash
npm run build
npm run start                  # http://localhost:3000
```

## Testing

End-to-end and accessibility tests (first time only: `npx playwright install chromium`):

```bash
npm run build
npm run test:e2e               # starts `next start` on port 3000 itself
```

Unit and component tests (`npm test`) cover the agents, guardrails, API routes and every
React component (React Testing Library + jsdom); CI enforces at least 95% line coverage.
The e2e suite runs the whole planner in Demo Mode, checks security headers and that the
page runs with no CSP violations, checks 44 px touch targets on a phone, and audits every screen with
[axe-core](https://github.com/dequelabs/axe-core) against WCAG 2.2 AA, including the form's
error state and keyboard-only use.

## Code quality

- **TypeScript at its strictest**: `strict` plus `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noImplicitOverride` and `noFallthroughCasesInSwitch`.
- **ESLint with zero warnings allowed**: Next.js core-web-vitals and TypeScript rules, plus function complexity ≤ 15, nesting depth ≤ 4, files ≤ 400 lines, no `any`, no non-null assertions, type-only imports and `eqeqeq`.
- **Small, single-purpose modules**: agents, graph state, guardrails, prompts, streaming and browser logic live in separate files, and the browser logic has no React in it, so each piece is tested on its own.
- **Consistent style**: Prettier and EditorConfig, checked in CI.

## Project structure

```text
app/                    Next.js routes: the planner page, /about, and the SSE API routes
  api/plan/             POST /api/plan (new plan) and /api/plan/refine (change request)
components/             React UI: brief form (split into small fields), live planning room,
                        plan sections
lib/agents/             The agent system
  graph.ts              Entry points and LangGraph wiring (runAgentTrioGraph, runRefinement)
  graphState.ts         Shared graph state, routing and the send-back rule
  mastermindNode.ts     Mastermind: breaks the brief down, routes change requests
  workhorseNode.ts      Workhorse: drafts or fixes the flagged sections in parallel
  devilsAdvocateNode.ts Devil's Advocate: guardrails, critique and the send-back decision
  nodeContext.ts        What the nodes share, and per-agent model settings
  refinement.ts         Turns a change request into fix instructions
  prompts.ts            Prompt builders with prompt-injection defences
  llm.ts / models.ts    Structured LLM calls, retries and model fallback (Groq, Gemini)
  demo.ts               Deterministic Demo Mode agents (no network)
lib/validators/         Code guardrails for schedule, budget, checklist and requirements
lib/client/             Browser logic with no React: run-state reducer, SSE reader, form rules,
                        health score, revision diffs, vendor templates, ripple simulation
lib/server/             Request guards, rate limiting and SSE streaming for the API
lib/schemas/            Zod schemas shared by the browser, the server and the agents
  eventInput.ts         The brief and its limits
  agentOutputs.ts       What each agent must return
  plan.ts               The finished plan, revisions and change requests
  stream.ts             Server-Sent Events of a planning run
lib/dates.ts            Calendar and time helpers (time-zone safe)
lib/logger.ts           Scoped server logging that never writes raw error objects
tests/unit/             Vitest unit and integration tests
tests/components/       React component tests (Testing Library, jsdom)
tests/e2e/              Playwright end-to-end and accessibility tests
```

## Environment Variables

| Variable                                              | Description                                                                                                                                                                                                                                                                                                              | Default                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `GROQ_API_KEY`                                        | Server-only Groq API key. Leave empty to run in deterministic **Demo Mode**.                                                                                                                                                                                                                                             | _(empty)_                                                                                 |
| `GROQ_MODEL_<ROLE>`                                   | Model for one agent. Roles: `MASTERMIND`, `SCHEDULE`, `BUDGET`, `CHECKLIST`, `DEVILS_ADVOCATE`. Defaults: `openai/gpt-oss-120b` for Mastermind and Devil's Advocate, `openai/gpt-oss-20b` for the three Workhorse tasks. Spreading the agents over models keeps each one under Groq's per-model tokens-per-minute limit. | _(see left)_                                                                              |
| `GROQ_MODEL`                                          | Puts every agent on one model (per-role values still win). Leave empty to keep the split.                                                                                                                                                                                                                                | _(empty)_                                                                                 |
| `GROQ_FALLBACK_MODELS`                                | Comma-separated models a call switches to when its model returns HTTP 429. A `gemini:` prefix sends the call to Google Gemini. Empty value turns switching off.                                                                                                                                                          | `openai/gpt-oss-120b,openai/gpt-oss-20b,gemini:gemini-flash-lite-latest,qwen/qwen3.8-27b` |
| `GEMINI_API_KEY`                                      | Optional server-only Google Gemini key (free from Google AI Studio). Gemini is used only when every Groq model is rate-limited; without a key it is skipped.                                                                                                                                                             | _(empty)_                                                                                 |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional [Upstash Redis](https://upstash.com) REST credentials. When set, the rate limit is shared by every server instance and survives restarts; client addresses are stored only as SHA-256 hashes. If the store is unreachable, the in-memory limiter takes over.                                                    | _(empty)_                                                                                 |
| `TRUST_PROXY_HOPS`                                    | Number of reverse proxies in front of the app that append to `X-Forwarded-For` (Vercel, nginx, Cloudflare, a load balancer = `1`). Used to find the real client IP for rate limiting. `0` ignores forwarding headers, so all clients share one limit.                                                                    | `1`                                                                                       |

---

## Scripts

- `npm run dev` — Start development server
- `npm run build` — Production Next.js build
- `npm run start` — Start production server
- `npm run lint` — ESLint check
- `npm run typecheck` — TypeScript strict check (`tsc --noEmit`)
- `npm test` — Run Vitest unit tests
- `npm run coverage` — Run Vitest with V8 coverage report
- `npm run test:e2e` — Run Playwright end-to-end and axe accessibility tests
- `npm run format:check` — Prettier check

---

## Security & Operational Notes

- **Server-only secrets**: `GROQ_API_KEY` and `GEMINI_API_KEY` are never exposed to the client bundle.
- **Prompt-injection defense**: User text is stripped of control characters, length-capped, and wrapped in `<user_data>` XML delimiters; agents are instructed to treat delimited text strictly as data.
- **Validation & XSS**: All inputs and LLM outputs are validated with Zod; no `dangerouslySetInnerHTML` is used.
- **Content Security Policy**: `proxy.ts` sets a per-request nonce CSP for pages (`script-src 'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'` scripts), so pages are rendered per request. In production `<style>` elements need the nonce as well; only `style` attributes are allowed inline (`style-src-attr`). API routes get `default-src 'none'`. An e2e test fails on any CSP violation.
- **Security Headers**: `next.config.ts` also sets `X-Frame-Options: DENY`, `Referrer-Policy`, `X-Content-Type-Options: nosniff`, a restrictive `Permissions-Policy`, HSTS, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Origin-Agent-Cluster` and `X-Permitted-Cross-Domain-Policies`, and turns off `X-Powered-By`. API responses are `Cache-Control: no-store`.
- **Request guard**: the API accepts only `application/json` bodies (`415` otherwise) and rejects cross-site browser requests (`403`), so other websites cannot spend the app's LLM quota.
- **Server-only modules**: the LLM and API modules import `server-only`, so the build fails if browser code ever imports them.
- **Supply chain**: CI runs `npm audit`; Dependabot and CodeQL are configured in `.github/`. See [SECURITY.md](SECURITY.md) for the full threat table and how to report a vulnerability.
- **Live LLM limits**: Each Groq request has a 20 s window; only timeouts, connection errors, HTTP 429 and 5xx are retried, all inside a 40 s budget per plan, so the Demo Mode fallback still fits in the route's 60 s limit. Client disconnects cancel in-flight requests.
- **Cache & Rate Limiter**: the API is limited to `10 req/min` per client (`429` with `Retry-After`), shared across instances through Upstash Redis when configured, otherwise an in-memory sliding window; `/api/plan` also keeps an in-memory SHA-256 input cache (`5 min` TTL, replaying the full SSE trail on cache hit). Plans produced by a Demo Mode fallback after a live-LLM failure are not cached. Without Upstash, both stores live in process memory and are **per-instance** in serverless/multi-instance deployments.
- **Client IP**: the rate-limit key is taken from `X-Forwarded-For` counting `TRUST_PROXY_HOPS` entries from the right, so client-forged entries are ignored. Next.js route handlers do not expose the socket address, so run the app behind a reverse proxy in production.
