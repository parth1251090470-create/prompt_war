# API Reference & Data Schemas

All API route handlers run on the Node.js runtime (`export const runtime = "nodejs"`, `maxDuration = 60`), enforce strict request guards, and stream execution progress over **Server-Sent Events (SSE)**.

---

## 1. Request Guards & Rate Limiting (`lib/server/planStream.ts`)

Every `POST` request to `/api/plan` and `/api/plan/refine` passes through:

1. **Content-Type Check (`rejectUntrustedRequest`):** Requires `application/json`; returns `415 Unsupported Media Type` otherwise.
2. **Cross-Site Request Guard (`isCrossSite`):** Rejects `Sec-Fetch-Site: cross-site` or mismatched `Origin` vs `Host` / `X-Forwarded-Host` with `403 Forbidden`.
3. **Per-IP Rate Limiting (`rateLimitResponse`):** Allows **10 requests per 60 seconds** per client IP (`429 Too Many Requests` with `Retry-After` header). Uses Upstash Redis when configured (`lib/security/sharedRateLimit.ts`), falling back to an in-memory sliding window (`lib/security/rateLimit.ts`).
4. **Streaming Body Cap (`readJsonBody`):** Reads chunked streams with a hard byte cap (`16,000` bytes for `/api/plan`; `200,000` bytes for `/api/plan/refine`), returning `413 Payload Too Large` if exceeded or `400 Bad Request` on invalid JSON.
5. **Zod Validation:** Validates payloads against `EventInputSchema` or `RefineRequestSchema`; returns `400 Bad Request` with flattened `fieldErrors` on failure.
6. **Client Abort Propagation:** Links `req.signal` to an `AbortController` so disconnecting cancels in-flight LLM calls.

---

## 2. Endpoints

### `POST /api/plan` (`app/api/plan/route.ts`)

Generates a new verified event plan from a brief and streams SSE events.

- **Request Body (`EventInputSchema`):**
  ```json
  {
    "eventType": "Product Launch",
    "date": "2027-01-04",
    "budget": 250000,
    "currency": "INR",
    "guests": 120,
    "startTime": "18:00",
    "location": "The Grand Courtyard, Bengaluru",
    "requirements": "Vegetarian options, Wheelchair access, Rain backup"
  }
  ```
- **Caching (`lib/cache/planCache.ts`):**
  - Computes a deterministic SHA-256 key (`computePlanCacheKey`) across normalized input fields.
  - Cache hits (within **5 min** TTL, max 100 entries) replay the full recorded SSE trail and emit `complete` with `cached: true`.
  - Plans produced via a Demo Mode fallback after a live-LLM failure are **not** cached.

---

### `POST /api/plan/refine` (`app/api/plan/refine/route.ts`)

Applies a plain-language change request to an existing `FinalPlan` and streams SSE events.

- **Request Body (`RefineRequestSchema`):**
  ```json
  {
    "plan": { "...FinalPlan..." },
    "instruction": "Guest count went up by 30"
  }
  ```
- **Constraints:**
  - `instruction`: trimmed string, `3` to `300` characters (`REFINE_INSTRUCTION_MAX`).
  - `plan.input.date`: must not be in the past; otherwise returns `400` (`"This plan's event date has passed, so it can no longer be refined."`).
  - Refinements are not cached. If Mastermind determines the instruction cannot apply (`RefinementNotApplicableError`), an SSE `error` event is emitted and the client keeps the existing plan unchanged.

---

## 3. Server-Sent Events (`StreamEvent`)

Responses have `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-store, no-transform`, and `X-Accel-Buffering: no`. Each frame is formatted as `data: <JSON>\n\n`.

| `type`        | Payload Fields                                          | Description                                                               |
| ------------- | ------------------------------------------------------- | ------------------------------------------------------------------------- |
| `agent_start` | `agent`, `revision`, `status`, `areas?`                 | Agent (`mastermind` \| `workhorse` \| `devils_advocate`) started working. |
| `agent_done`  | `agent`, `revision`, `status`, `isDemoMode?`            | Agent finished its step.                                                  |
| `critique`    | `revision`, `issues`, `approved`, `sentBack`, `summary` | Devil's Advocate + validator audit outcome.                               |
| `revision`    | `revision`, `fixedAreas`                                | Emitted when flagged sections are sent back to Workhorse.                 |
| `complete`    | `plan` (`FinalPlan`), `cached` (`boolean`)              | Final plan dossier ready.                                                 |
| `error`       | `message`                                               | Sanitized user-facing error message (no internal details leaked).         |

---

## 4. Core Zod Schemas & Input Limits (`lib/schemas/event.ts`)

### `EVENT_INPUT_LIMITS`

| Field          | Rule                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eventType`    | String, `2..80` chars (presets: `Wedding Reception`, `Tech Conference`, `Product Launch`, `Birthday Soiree`, `Corporate Offsite`, `Art Exhibition`, or custom) |
| `date`         | `YYYY-MM-DD`, valid calendar date, `>= getEarliestTimeZoneTodayDateString()` (UTC-12 server bound; local today enforced in browser)                            |
| `budget`       | Coerced finite number, `100` to `1,000,000,000`                                                                                                                |
| `currency`     | `"INR"` \| `"USD"` \| `"EUR"` \| `"GBP"` \| `"AED"` \| `"SGD"` (default `"INR"`)                                                                               |
| `guests`       | Integer, `1` to `10,000`                                                                                                                                       |
| `startTime`    | 24-hour `HH:MM` (default `"18:00"`)                                                                                                                            |
| `location`     | Optional string, max `80` chars                                                                                                                                |
| `requirements` | Optional string, max `300` chars                                                                                                                               |

### Output Section Schemas

- **`ScheduleSlotSchema`:** `startTime` (`HH:MM`), `endTime` (`HH:MM`), `title` (`1..120`), `owner` (`1..80`), `notes` (`1..300`). `ScheduleOutputSchema` holds `2..20` slots.
- **`BudgetLineSchema`:** `category` (`1..80`), `amount` (`>= 0`), `percentage` (`0..100`), `rationale` (`1..240`). `BudgetOutputSchema` holds `2..15` items + `contingencyNote` (`1..300`).
- **`ChecklistItemSchema`:** `id`, `category` (`food` \| `seating` \| `venue` \| `logistics` \| `safety` \| `av_tech` \| `guest_exp`), `task` (`1..200`), `quantityHint` (`1..100`), `dueDaysBefore` (`0..365`), `priority` (`essential` \| `recommended`). `ChecklistOutputSchema` holds `4..30` items.
- **`FinalPlanSchema`:** Combines `input`, `mastermindSummary`, `tasks`, `schedule`, `budget`, `checklist`, `revisions`, `devilAdvocateSummary`, `approved`, `unresolvedIssues`, `isDemoMode`, and `refinements` (capped at `MAX_REFINEMENTS = 20`).
