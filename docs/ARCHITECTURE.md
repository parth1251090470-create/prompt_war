# Architecture — The Agent Trio

**The Agent Trio** is a self-correcting multi-agent event planning system built on a **LangGraph `StateGraph`** combined with **deterministic TypeScript validators**. Rather than trusting a single-pass LLM completion, it separates planning, parallel execution, deterministic checking, and adversarial review with an automated conditional send-back loop.

---

## 1. High-Level Agent Flow

```mermaid
flowchart LR
    START((START)) --> MM[Mastermind Node<br/>gpt-oss-120b]
    MM --> WH[Workhorse Node<br/>Parallel: gpt-oss-20b]
    WH --> VAL[Deterministic Validators<br/>budget / schedule / checklist]
    VAL --> DA[Devil's Advocate Node<br/>gpt-oss-120b]
    DA -->|sendBack == true<br/>issues > 0 AND revisions < 2| WH
    DA -->|approved OR revisions == 2<br/>OR no actionable issues| END((END))
```

Implemented in [`lib/agents/graph.ts`](../lib/agents/graph.ts), [`lib/agents/graphState.ts`](../lib/agents/graphState.ts), and [`lib/agents/nodes.ts`](../lib/agents/nodes.ts).

---

## 2. Graph State (`AgentGraphState`)

Defined in `lib/agents/graphState.ts` using LangGraph's `Annotation.Root`:

| Field                  | Type               | Purpose                                                                                                                                 |
| ---------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `input`                | `EventInput`       | Sanitized and Zod-validated event brief (`eventType`, `date`, `budget`, `currency`, `guests`, `startTime`, `location`, `requirements`). |
| `mastermindSummary`    | `string`           | Strategic summary emitted by Mastermind.                                                                                                |
| `tasks`                | `TaskAssignment[]` | 3–6 bounded task assignments (`venue_timing`, `schedule`, `budget`, `checklist`).                                                       |
| `schedule`             | `ScheduleSlot[]`   | Chronological run-of-show slots (`startTime`, `endTime`, `title`, `owner`, `notes`).                                                    |
| `budget`               | `BudgetOutput`     | Category line items (`items`) plus `contingencyNote`.                                                                                   |
| `checklist`            | `ChecklistItem[]`  | Guest-scaled operational tasks with `dueDaysBefore` and `priority`.                                                                     |
| `issues`               | `CritiqueIssue[]`  | Active critique issues to fix in the next Workhorse pass (or open issues at end).                                                       |
| `affectedAreas`        | `CritiqueArea[]`   | Subset of `["schedule", "budget", "checklist"]` that Workhorse must draft or revise.                                                    |
| `revisions`            | `number`           | Completed send-back rounds (`0` initially, capped at `MAX_REVISIONS = 2`).                                                              |
| `revisionHistory`      | `RevisionRecord[]` | Full audit trail of every send-back round (`revision`, `issues`, `fixedAreas`, `timestamp`).                                            |
| `devilAdvocateSummary` | `string`           | Final audit summary from Devil's Advocate.                                                                                              |
| `approved`             | `boolean`          | `true` only when `issues.length === 0` and Devil's Advocate returns `status: "approved"`.                                               |
| `sendBack`             | `boolean`          | Computed via `shouldSendBack(approved, issues.length, revisions)`.                                                                      |

---

## 3. Agent Nodes

### I. Mastermind (`createMastermindNode`)

- **Initial Run:** Parses the XML-delimited brief (`buildMastermindPrompt`) with `temperature = 0.3`, `maxTokens = 1000` against `MastermindOutputSchema`, emitting bounded assignments and setting `affectedAreas = ["schedule", "budget", "checklist"]`.
- **Refinement Run (`routeRefinement`):** When invoked via `runRefinement()`, Mastermind uses `buildRefinePrompt` (`temperature = 0.2`) and `RefineRoutingSchema` to:
  1. Detect any updates to the brief itself (`guests`, `budget`, `startTime`, `location`, `requirements`) via `applyBriefChanges`.
  2. Map the plain-English change to affected sections (`schedule`, `budget`, `checklist`) via `refinementIssues`.
  3. Throw `RefinementNotApplicableError` if the request does not apply to the plan (preserving the existing plan).

### II. Workhorse (`createWorkhorseNode`)

- Executes **only** the sections listed in `state.affectedAreas` in parallel using `Promise.all` (`temperature = 0.2`):
  - **Schedule** (`ScheduleOutputSchema`, `maxTokens = 1100`)
  - **Budget** (`BudgetOutputSchema`, `maxTokens = 1000`)
  - **Checklist** (`ChecklistOutputSchema`, `maxTokens = 1500`, passed through `ensureUniqueChecklistIds`)
- Untouched sections are carried forward unchanged.
- On a send-back or refinement, Workhorse receives the **current draft** (`<current_draft>...</current_draft>`) alongside `FIX THESE CRITIQUE ISSUES`, preserving sections and details that were already valid.

### III. Devil's Advocate & Deterministic Validators (`createDevilsAdvocateNode`)

Every draft passes through **two** verification stages before approval:

#### Stage A: Deterministic TypeScript Validators (`lib/validators/`)

1. **`validateBudget` (`lib/validators/budget.ts`)**
   - **Overspend Guard:** Flags `high` if `sum(items.amount) > totalBudget`, reporting the exact overspend amount.
   - **Utilization Floor:** Flags `medium` if allocated spend is `< 80%` of `totalBudget`.
   - **Contingency Buffer:** Requires a category matching `/contingenc|buffer|reserve|emergency/i` totaling `>= 5%` of `totalBudget`.
   - **Category Skew:** Flags any single non-core category (excluding venue, catering, food, beverage, hospitality) consuming `> 65%` of `totalBudget`.

2. **`validateSchedule` (`lib/validators/schedule.ts`)**
   - **Minimum Slots:** Flags `high` if fewer than 2 slots exist.
   - **Midnight Unwrapping (`normalizeTimeline`):** Unwraps schedules that cross midnight (e.g., `22:00` → `01:30`) onto a continuous minute timeline.
   - **Slot Duration:** Every slot must be `> 0` minutes and `<= 16 hours`.
   - **Overlap Detection:** Sorts slots by `startAbs` and verifies `curr.startAbs >= latest.endAbs` across all slots.
   - **24-Hour Span:** Total window (`maxEnd - minStart`) must be `<= 24 hours`.

3. **`validateChecklist` (`lib/validators/checklist.ts`)**
   - **Essential Coverage:** Requires food/beverage, seating/layout, and venue/logistics items.
   - **Crowd Safety:** Requires safety/first-aid/egress coverage whenever `guests >= 50`.
   - **Guest Scaling:** For `guests >= 5`, requires at least 2 items containing numeric or headcount scaling hints.
   - **Reachable Deadlines:** Flags any item where `dueDaysBefore > daysUntilEvent` (deadline already in the past).

#### Stage B: Adversarial LLM Review (`DevilsAdvocateOutputSchema`)

- Receives the brief, all three drafted sections, `validatorIssues`, and `previousCriticIssues` (`temperature = 0.25`, `maxTokens = 1000`).
- Merged via `mergeCritiqueIssues(validatorIssues, review.issues)`.
- `shouldSendBack(approved, issues.length, state.revisions)` triggers a loop back to `workhorse` via `routeAfterCritique` for up to **`MAX_REVISIONS = 2`**.
- If issues persist after the second revision, `approved` stays `false` and `unresolvedIssues` are returned so the UI marks the plan **Needs review**.

---

## 4. Model Routing, Budgets & Resilience (`lib/agents/models.ts` & `llm.ts`)

| Role              | Default Model         | Output Token Cap |
| ----------------- | --------------------- | ---------------- |
| `mastermind`      | `openai/gpt-oss-120b` | `1000`           |
| `schedule`        | `openai/gpt-oss-20b`  | `1100`           |
| `budget`          | `openai/gpt-oss-20b`  | `1000`           |
| `checklist`       | `openai/gpt-oss-20b`  | `1500`           |
| `devils_advocate` | `openai/gpt-oss-120b` | `1000`           |

- **Model Spreading:** Splitting Mastermind/Devil's Advocate (`120b`) and Workhorse (`20b`) distributes token consumption across Groq's per-model TPM quotas.
- **Time Budget & Retries:** `LIVE_LLM_BUDGET_MS = 40_000` (40 s overall deadline under the route's 60 s `maxDuration`), `REQUEST_TIMEOUT_MS = 20_000`, up to `MAX_RETRIES = 2` with exponential backoff honoring `Retry-After` (capped at `10_000 ms`).
- **429 Fallback Chain (`DEFAULT_FALLBACK_MODELS`):** `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → `gemini:gemini-flash-lite-latest` (when `GEMINI_API_KEY` is set) → `qwen/qwen3.8-27b`.
- **JSON Repair (`lib/agents/jsonRepair.ts`):** If native tool-calling fails on a model, falls back to raw JSON repair and re-parses against the Zod schema.
- **Graceful Fallbacks:**
  - In `runAgentTrioGraph` (new plan): if live LLM calls fail (or `GROQ_API_KEY` is unset), falls back to deterministic **Demo Mode** (`lib/agents/demo.ts`), which includes intentional flaws on draft 0 to demonstrate a real send-back loop.
  - If a later revision round fails mid-run, `RunTracker.lastReviewed` returns the last fully reviewed draft with `approved: false`.
  - In `runRefinement`: a failed live refinement preserves the user's current plan unchanged and emits an `error` event.
