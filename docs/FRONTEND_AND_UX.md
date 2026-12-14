# Frontend, UX & Exports Guide

The frontend is built with **Next.js 16 (App Router)**, **React 19**, and **Tailwind CSS 4**, separating React components (`components/`) from pure TypeScript client logic (`lib/client/`, `lib/planStorage.ts`, `lib/export/`).

---

## 1. Visual Design System & Accessibility

Defined in [`app/layout.tsx`](../app/layout.tsx) and [`app/globals.css`](../app/globals.css):

- **Typography:** `Fraunces` (`--font-display`), `Inter Tight` (`--font-sans`), and `JetBrains Mono` (`--font-mono`) loaded via `next/font/google`.
- **Palette (WCAG 2.2 AA Contrast):**
  - Bone paper background: `#f2eee6` (`--color-bone`)
  - Deep ink green text: `#0f1f1a` (`--color-ink`)
  - Pond teal accent: `#1d4d45` (`--color-pond`), soft teal `#2e6b61` (`--color-pond-soft`)
  - Vermilion / alert accents: `#be3f1b` (`--color-vermilion`), `#b73a17` (`--color-alert`), decorative flame `#d94e28` (`--color-flame`)
- **Accessibility:**
  - Skip-to-main-content link, semantic `<fieldset>`/`<section>` landmarks, `aria-live="polite"` milestone announcements, and focus management (`viewHeadingRef`) across View Transitions.
  - Minimum `44px` touch targets across buttons, chips, links, and checklist rows.
  - Verified with `axe-core` against WCAG 2.2 AA in Playwright E2E tests.

---

## 2. Component Breakdown (`components/`)

| Component                 | Responsibility                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PlannerWorkspace.tsx`    | Top-level state orchestrator: manages form vs. results view, SSE streaming (`postAndStreamEvents`), View Transitions API, aborted request cleanup, and `localStorage` plan restoration (`useSavedPlan`).                        |
| `PlannerHero.tsx`         | Editorial hero introducing Mastermind, Workhorse, and Devil's Advocate alongside the 2-round send-back guarantee.                                                                                                               |
| `EventForm.tsx`           | Two-step brief form (_01. The essentials_, _02. The details_) with preset/custom event types, live `daysBetween` preparation hint, live `budgetPerGuest` preview, quick requirement chips, and `MagneticButton` submit CTA.     |
| `PondRippleCanvas.tsx`    | Client-only (`ssr: false`) interactive background canvas driven by `lib/client/rippleField.ts`; emits teal or vermilion ripples on `agent_start` and `critique` events.                                                         |
| `AgentTrioStage.tsx`      | Live Planning Room displaying revision number, round progress bar, status pills (`IDLE`, `WORKING`, `DONE`, `APPROVED`, `SENT BACK`, `NEEDS REVIEW`), Demo/Cached badges, and collapsible **Execution trail**.                  |
| `PlanOverview.tsx`        | Summary dossier showing verification badge (`Verified plan` vs `Needs review`), fix-round count, 4 key stat cards (Schedule slots, Budget %, Checklist tasks, Review result), and quick section jump pills.                     |
| `RefinePanel.tsx`         | Dark surface-ink panel for **Refine with AI** with plain-text prompt input (`3..300` chars), suggestion chips, applied-change history (`Changes applied`), and error preservation (keeps typed text on failure for easy retry). |
| `ScheduleTimeline.tsx`    | Chronological vertical timeline anchored to guest arrival time, computing slot durations (including midnight-crossing slots) and displaying assigned owners and notes.                                                          |
| `BudgetSplit.tsx`         | Interactive SVG donut chart showing `% of budget used`, per-guest spend, unallocated buffer, highlighted contingency safety note, and per-category horizontal bars with rationale.                                              |
| `ChecklistSection.tsx`    | Deadline-sorted task list (`dueDaysBefore` descending, essential tasks first) with **Overdue**, **Due today**, and **Due soon** badges, live completion progress bar, and persisted checkboxes.                                 |
| `DevilsAdvocatePanel.tsx` | Transparent audit trail listing `Code Guardrail`, `LLM Critic`, or `Your Change` issues across every revision round, plus open issues if marked `Needs review`.                                                                 |
| `ExportToolbar.tsx`       | Actions to reset (`Plan another event`), `Copy as text`, `Add to calendar (.ics)`, `Print / PDF`, and `Download JSON`.                                                                                                          |

---

## 3. Pure Client Modules & Browser Persistence

- **`lib/client/agentRun.ts`:** Pure reducer (`agentRunReducer`) mapping `StreamEvent`s into UI card states, active revision, milestone announcement, and execution trail entries.
- **`lib/client/sseStream.ts`:** Streaming `fetch` + SSE parser (`postAndStreamEvents`) delivering typed `StreamEvent`s without React dependencies.
- **`lib/client/eventForm.ts`:** Browser-side validation (`validateEventForm`), `defaultEventDate`, `budgetPerGuest`, `preparationHint`, and `appendRequirement`.
- **`lib/planStorage.ts` & `lib/usePlanStorage.ts`:**
  - Persists the latest plan (`agent-trio:last-plan`) and per-plan checklist completion (`agent-trio:checklist:<planId>` using FNV-1a `getPlanId`) via `useSyncExternalStore`, with an in-memory fallback if `localStorage` is blocked or full.
  - **`carryOverChecklistProgress(prevPlan, nextPlan)`:** Preserves ticked checklist items across **Refine with AI** runs whenever a task's `id` or normalized `task` text matches.

---

## 4. Calendar Export (`lib/export/ics.ts`)

`buildPlanIcs(plan, planId)` generates a standards-compliant **RFC 5545** iCalendar (`.ics`) file:

- Escapes `TEXT` values (`escapeText`) and folds lines at 75 octets (`foldLine`) safely without splitting multi-byte UTF-8 characters.
- Emits one transparent all-day `VEVENT` per checklist task on its computed due date (`shiftDate(input.date, -item.dueDaysBefore)`).
- Emits one timed `VEVENT` per schedule slot using `normalizeTimeline` so post-midnight slots automatically land on the next calendar day in floating local time, with `LOCATION` populated when provided.
