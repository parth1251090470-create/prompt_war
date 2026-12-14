import Link from "next/link";

/** The "How it works" page: the three agents, the guardrails and the send-back loop. */
export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
      <p className="font-mono-tech text-[11px] tracking-[0.22em] uppercase text-pond">
        Architecture &amp; Guardrails
      </p>
      <h1 className="font-display mt-3 text-4xl leading-tight tracking-tight text-ink sm:text-6xl">
        How <span className="italic text-pond">The Agent Trio</span> works.
      </h1>

      <div className="mt-10 space-y-8 border-t border-[rgba(15,31,26,0.14)] pt-8">
        <section>
          <h2 className="font-display text-2xl text-ink">01. Mastermind</h2>
          <p className="mt-2 text-base leading-relaxed text-ink/80">
            Mastermind ingests the sanitized event brief (event type, target date, budget, currency,
            and guest count) and decomposes it into four bounded workstreams with explicit
            constraints before any drafting begins.
          </p>
        </section>

        <section className="border-t border-[rgba(15,31,26,0.14)] pt-6">
          <h2 className="font-display text-2xl text-ink">02. Workhorse</h2>
          <p className="mt-2 text-base leading-relaxed text-ink/80">
            Workhorse executes the schedule, budget allocation, and operations checklist in parallel
            using structured Zod schemas. On a send-back revision, Workhorse re-runs only the
            sections flagged by the audit.
          </p>
        </section>

        <section className="border-t border-[rgba(15,31,26,0.14)] pt-6">
          <h2 className="font-display text-2xl text-ink">
            03. Devil&apos;s Advocate &amp; Deterministic Guardrails
          </h2>
          <p className="mt-2 text-base leading-relaxed text-ink/80">
            Before any plan is approved, deterministic TypeScript validators check exact budget
            totals, budget utilisation, contingency reserves, schedule slot overlaps (including
            midnight-crossing events), and guest-scaled checklist coverage. Any failed guardrail or
            LLM critique triggers a real LangGraph conditional edge back to Workhorse (up to 2
            revisions). If issues remain after the second revision, the plan is marked Needs Review
            and the open issues are listed rather than shown as verified.
          </p>
        </section>

        <div className="border-t border-[rgba(15,31,26,0.14)] pt-6">
          <Link
            href="/"
            className="font-mono-tech inline-flex min-h-[44px] items-center bg-ink px-6 py-3 text-xs tracking-[0.16em] uppercase text-bone hover:bg-pond"
          >
            Open the Planner
          </Link>
        </div>
      </div>
    </div>
  );
}
