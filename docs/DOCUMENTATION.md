# The Agent Trio (`prompt_war`) — Complete Project Documentation

**The Agent Trio** is an AI-powered event planner built by **Syntax Squad** where three LangGraph agents — **Mastermind**, **Workhorse**, and **Devil's Advocate** — collaborate with deterministic TypeScript code guardrails to draft, audit, and self-correct complete event plans before presenting them to the user.

- **Live Deployment:** https://prompt-warx-syntax-squad.onrender.com/
- **Source Repository:** https://github.com/parth1251090470-create/prompt_war
- **Explainer Video:** [The_Agent_Trio_Explainer.mp4](../../The_Agent_Trio_Explainer.mp4)

---

## Documentation Index

| Guide                                                              | What It Covers                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [**Architecture & Agents**](./ARCHITECTURE.md)                     | LangGraph `StateGraph`, Mastermind / Workhorse / Devil's Advocate nodes, deterministic validators, conditional send-back loop (`MAX_REVISIONS = 2`), model split, 429 fallback, and Demo Mode. |
| [**API & Schemas**](./API_AND_SCHEMAS.md)                          | `POST /api/plan`, `POST /api/plan/refine`, request guards (`415`/`403`/`429`/`413`/`400`), SSE `StreamEvent` protocol, SHA-256 replay cache, and all Zod 4 schemas.                            |
| [**Frontend, UX & Exports**](./FRONTEND_AND_UX.md)                 | React 19 UI components, editorial design tokens, interactive Pond Ripple canvas, `localStorage` persistence, **Refine with AI**, and RFC 5545 `.ics` calendar export.                          |
| [**Security, Deployment & Testing**](./SECURITY_AND_DEPLOYMENT.md) | Per-request nonce CSP, security headers, prompt-injection sanitization, Upstash Redis rate limiting, environment variables, and the 191-test / 98%-coverage CI pipeline.                       |
| [**Security Policy**](../SECURITY.md)                              | Vulnerability reporting and threat-mitigation matrix.                                                                                                                                          |
| [**Quick Start README**](../README.md)                             | Project overview, screenshots, badges, and setup commands.                                                                                                                                     |

---

## End-to-End Request Lifecycle

1. **User Brief (`EventForm.tsx`):** User enters event type, target date, budget & currency, guest count, arrival time, venue, and requirements. Browser validates inputs and submits `POST /api/plan`.
2. **Server Guards (`/api/plan/route.ts` & `planStream.ts`):** Verifies `application/json`, rejects cross-site origins (`403`), enforces `10 req/min` per-IP rate limiting (`429`), checks the 5-minute SHA-256 input cache, and opens an SSE stream.
3. **Mastermind (`lib/agents/nodes.ts`):** Sanitizes inputs inside `<user_data>` XML delimiters and decomposes the brief into 4 bounded workstreams (`venue_timing`, `schedule`, `budget`, `checklist`).
4. **Workhorse (`Promise.all`):** Drafts Schedule, Budget Split, and Checklist in parallel against strict Zod 4 schemas (with JSON-repair fallback).
5. **Devil's Advocate & Deterministic Validators (`lib/validators/`):**
   - `validateBudget`: enforces `sum <= totalBudget`, `>= 80%` utilization, `>= 5%` contingency reserve, and `<= 65%` non-core category skew.
   - `validateSchedule`: enforces zero overlapping slots (supporting midnight-crossing events), valid durations, and `<= 24h` span.
   - `validateChecklist`: verifies food, seating, venue/logistics, safety (`>= 50` guests), guest-scaled quantities, and reachable deadlines.
   - **Conditional Send-Back (`routeAfterCritique`):** Only flawed sections are sent back to Workhorse with explicit `fix_instruction`s for up to **2 revisions**.
6. **Verified Output & Iteration:**
   - Displays **Verified plan** (or **Needs review** with open issues if unresolved after 2 revisions).
   - Supports live **Refine with AI** (`POST /api/plan/refine`), persistent checklist tracking (`localStorage`), `.ics` calendar export, Print/PDF, Copy as text, and JSON download.

---

## Repository Directory Map

```text
app/
  layout.tsx                  Fonts, editorial shell, skip link, nonce-rendered pages
  page.tsx                    Renders PlannerWorkspace
  about/page.tsx              /about architecture overview page
  globals.css                 Design tokens (#f2eee6, #0f1f1a, #1d4d45, #d94e28) & utilities
  api/plan/route.ts           POST /api/plan (SSE new plan + cache)
  api/plan/refine/route.ts    POST /api/plan/refine (SSE plain-language refinement)
components/
  PlannerWorkspace.tsx        Client orchestrator, SSE stream consumer, storage sync
  PlannerHero.tsx             Landing hero & trio summary card
  EventForm.tsx               2-step brief form with presets, validation & chips
  PondRippleCanvas.tsx        Background canvas responding to live agent events
  AgentTrioStage.tsx          Live Planning Room cards, progress bar & execution trail
  PlanOverview.tsx            Plan header, verification badge, metrics & quick jumps
  RefinePanel.tsx             "Refine with AI" prompt box & applied-change history
  ScheduleTimeline.tsx        Chronological run-of-show timeline
  BudgetSplit.tsx             SVG donut chart, per-guest cost, safety buffer & bars
  ChecklistSection.tsx        Deadline-sorted checklist with status flags & persistence
  DevilsAdvocatePanel.tsx     Revision audit log & unresolved-issue reporting
  ExportToolbar.tsx           Copy text, .ics calendar, Print/PDF, JSON download
lib/
  agents/                     LangGraph StateGraph, nodes, prompts, LLM retries/fallbacks, Demo Mode
  validators/                 Deterministic TS validators (budget, schedule, checklist)
  schemas/event.ts            Shared Zod 4 schemas & StreamEvent types
  security/                   Input sanitization, client IP extraction, rate limiters
  server/planStream.ts        Request guards, body limits & SSE stream builder
  cache/planCache.ts          SHA-256 in-memory plan + SSE trail cache
  client/                     React-free browser state reducer, SSE reader, form & ripple logic
  export/ics.ts               RFC 5545 iCalendar generator
  planStorage.ts              localStorage + in-memory external store for plans & checklist ticks
tests/
  unit/                       Vitest unit & integration suites
  components/                 React Testing Library component suites
  e2e/                        Playwright E2E, security headers, CSP, touch & axe WCAG 2.2 AA
proxy.ts                      Per-request nonce CSP middleware
next.config.ts                Security headers, Turbopack config, API deny-all CSP
```
