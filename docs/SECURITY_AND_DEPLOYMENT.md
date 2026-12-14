# Security, Deployment & Testing Guide

---

## 1. Security Architecture

Full threat-model coverage is documented in [`SECURITY.md`](../SECURITY.md) and enforced across the codebase:

### Content Security Policy (`proxy.ts`)

- Every page request receives a fresh random Base64 nonce (`crypto.randomUUID()`).
- `buildContentSecurityPolicy` sets:
  - `script-src 'self' 'nonce-<nonce>' 'strict-dynamic'` (plus `'unsafe-eval'` in dev only)
  - `style-src 'self' 'nonce-<nonce>'`, `style-src-attr 'unsafe-inline'` in production
  - `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src 'self'`
- `app/layout.tsx` calls `await connection()` so pages render per request with a fresh nonce.

### Security Headers (`next.config.ts`)

- `poweredByHeader: false`
- API routes (`/api/:path*`): `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` and `Cache-Control: no-store, no-transform`
- All routes: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security` (2 years + preload), `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-DNS-Prefetch-Control: off`, and locked-down `Permissions-Policy`.

### Prompt-Injection & Server-Only Boundaries

- `lib/security/sanitize.ts`: strips ASCII control and zero-width characters (`stripControlChars`), caps lengths, removes `<` `>` (`sanitizeUserText`), and wraps user fields in `<user_data field="...">` / `<current_draft>` XML delimiters (`delimitUserText`).
- `lib/agents/prompts.ts`: instructs every agent via `INJECTION_GUARD` to treat delimited text strictly as data.
- `server-only` imports in `lib/agents/llm.ts` and `lib/server/planStream.ts` prevent accidental client bundling of secrets or server guards.

### Client IP & Distributed Rate Limiting (`lib/security/`)

- `getClientIp` (`clientIp.ts`) reads `X-Forwarded-For` counting `TRUST_PROXY_HOPS` (default `1`) from the right so spoofed client headers are ignored.
- `consumeRateLimit` (`sharedRateLimit.ts`) uses Upstash Redis REST (storing client IPs only as SHA-256 hashes) when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set, falling back to an in-memory window (`rateLimit.ts`) if unset or unreachable.

---

## 2. Environment Variables

See [`.env.example`](../.env.example) and [`README.md`](../README.md):

| Variable                   | Required | Description                                                                                | Default                                                                                   |
| -------------------------- | -------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `GROQ_API_KEY`             | Optional | Server-only Groq key. Empty = deterministic **Demo Mode**.                                 | _(empty)_                                                                                 |
| `GROQ_MODEL_<ROLE>`        | Optional | Overrides model for `MASTERMIND`, `SCHEDULE`, `BUDGET`, `CHECKLIST`, or `DEVILS_ADVOCATE`. | `120b` / `20b` split                                                                      |
| `GROQ_MODEL`               | Optional | Overrides all agent models (per-role vars win).                                            | _(empty)_                                                                                 |
| `GROQ_FALLBACK_MODELS`     | Optional | Comma-separated fallback models on HTTP 429 (`gemini:` routes to Google Gemini).           | `openai/gpt-oss-120b,openai/gpt-oss-20b,gemini:gemini-flash-lite-latest,qwen/qwen3.8-27b` |
| `GEMINI_API_KEY`           | Optional | Google Gemini API key used when Groq models hit rate limits.                               | _(empty)_                                                                                 |
| `UPSTASH_REDIS_REST_URL`   | Optional | Upstash Redis REST endpoint for multi-instance rate limiting.                              | _(empty)_                                                                                 |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Upstash Redis REST token.                                                                  | _(empty)_                                                                                 |
| `TRUST_PROXY_HOPS`         | Optional | Reverse proxies appending `X-Forwarded-For` (`1` on Render/Vercel/Cloudflare).             | `1`                                                                                       |

---

## 3. Local Setup & Production Deployment

**Requirements:** Node.js `>= 22` (`.nvmrc` specifies `22`) and npm.

```bash
npm install
cp .env.example .env.local   # Optional: add GROQ_API_KEY for live agents
npm run dev                  # http://localhost:3000
```

Production build & start (used on Render at `https://prompt-warx-syntax-squad.onrender.com/`):

```bash
npm run build
npm run start
```

---

## 4. Testing, Coverage & CI Quality Gates

| Command                | Scope                                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`             | Vitest unit, integration, and React Testing Library component tests (`tests/unit/`, `tests/components/`)                                                                                            |
| `npm run coverage`     | V8 line coverage report (CI enforces `>= 95%`; project achieves **98%**)                                                                                                                            |
| `npm run test:e2e`     | Playwright E2E against production `next start`: full planner flow in Demo Mode, security headers, zero CSP violations, `44px` mobile touch targets, and `axe-core` WCAG 2.2 AA audit (`tests/e2e/`) |
| `npm run typecheck`    | Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noImplicitOverride`)                                                         |
| `npm run lint`         | ESLint with `--max-warnings=0`, max complexity `15`, max depth `4`, max file lines `400`, no `any`, no `!` non-null assertions                                                                      |
| `npm run format:check` | Prettier formatting check                                                                                                                                                                           |

**CI/CD (`.github/`):** GitHub Actions runs lint, typecheck, format check, unit/component coverage, production build, Playwright E2E, and `npm audit`, alongside **CodeQL** (`security-extended`) and weekly **Dependabot** updates.
