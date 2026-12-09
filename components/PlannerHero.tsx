import type { Ref } from "react";

const FEATURES = ["Schedule", "Budget split", "Checklist with deadlines", "Calendar export"];

const HOW_IT_WORKS = [
  {
    name: "Mastermind",
    text: "Breaks your brief into clear tasks and assigns them.",
    badgeClass: "bg-bone text-ink",
  },
  {
    name: "Workhorse",
    text: "Builds the schedule, budget and checklist in parallel.",
    badgeClass: "bg-pond-soft text-bone",
  },
  {
    name: "Devil's Advocate",
    text: "Hunts for mistakes and risks, and sends work back to be fixed.",
    badgeClass: "bg-vermilion text-bone",
  },
];

interface PlannerHeroProps {
  /** Receives the page heading, so the workspace can move focus to it. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** The landing introduction above the event brief form. */
export default function PlannerHero({ headingRef }: PlannerHeroProps) {
  return (
    <section className="no-print pb-10 sm:pb-12">
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="reveal-stagger lg:col-span-7">
          <p className="eyebrow inline-flex items-center gap-2 rounded-full bg-pond/10 px-3 py-1.5">
            <span className="status-dot text-pond-soft" aria-hidden="true" />
            AI event planner
          </p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-display mt-5 focus:outline-none text-[2.6rem] leading-[1.02] tracking-tight text-ink sm:text-6xl"
          >
            Plan any event with an AI <span className="italic text-pond">trio</span> that checks its
            own work.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink/75">
            Tell us the event, date, budget and guests. Three agents build a schedule, a budget
            split and a checklist, then catch overspending, clashing timings and forgotten items
            before you do.
          </p>
          <ul
            aria-label="What you get"
            className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink/80"
          >
            {FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-pond text-[11px] text-bone"
                >
                  ✓
                </span>
                {feature}
              </li>
            ))}
          </ul>
        </div>

        <aside
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="surface-ink reveal-stagger reveal-delay-2 relative scroll-mt-24 p-6 sm:p-7 lg:col-span-5"
        >
          <h2
            id="how-it-works-heading"
            className="font-mono-tech text-[11px] tracking-[0.2em] text-bone/70 uppercase"
          >
            How the trio works
          </h2>
          <ol className="mt-5 space-y-4">
            {HOW_IT_WORKS.map((step, idx) => (
              <li key={step.name} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className={`font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base ${step.badgeClass}`}
                >
                  {idx + 1}
                </span>
                <div>
                  <h3 className="font-display text-xl text-bone">{step.name}</h3>
                  <p className="text-sm leading-relaxed text-bone/75">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-5 flex items-center gap-2 rounded-xl border border-bone/15 bg-bone/5 px-3 py-2.5 text-sm text-bone/85">
            <span aria-hidden="true" className="text-lg text-coral">
              ↺
            </span>
            Flawed work is sent back and fixed — up to two rounds — before you see it.
          </p>
        </aside>
      </div>
    </section>
  );
}
