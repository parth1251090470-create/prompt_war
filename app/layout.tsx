import type { Metadata } from "next";
import { Fraunces, Inter_Tight, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  style: ["normal", "italic"],
  display: "swap",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "The Agent Trio — AI Event Planner",
  description:
    "Three AI agents — Mastermind, Workhorse, and Devil's Advocate — collaborate with deterministic guardrails to craft a practical, verified event plan.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Render per request: the CSP script nonce set in proxy.ts must be fresh on every page.
  await connection();

  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${interTight.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased selection:bg-pond selection:text-bone">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-ink focus:px-4 focus:py-3 focus:text-sm focus:text-bone focus:outline-2 focus:outline-offset-2 focus:outline-flame"
        >
          Skip to main content
        </a>

        <div className="grain-overlay" aria-hidden="true" />

        <div className="relative z-10 flex min-h-screen flex-col">
          <header className="no-print sticky top-0 z-40 border-b border-[rgba(15,31,26,0.1)] bg-bone/80 backdrop-blur-md">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-2 sm:px-8">
              <Link
                href="/"
                className="flex min-h-[44px] items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pond"
              >
                <span aria-hidden="true" className="flex items-center -space-x-1.5">
                  <span className="h-3.5 w-3.5 rounded-full bg-ink ring-2 ring-bone" />
                  <span className="h-3.5 w-3.5 rounded-full bg-pond-soft ring-2 ring-bone" />
                  <span className="h-3.5 w-3.5 rounded-full bg-flame ring-2 ring-bone" />
                </span>
                <span className="font-display text-lg tracking-tight text-ink">
                  The Agent <span className="italic text-pond">Trio</span>
                </span>
              </Link>
              <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-2">
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm text-ink/80 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pond"
                >
                  Planner
                </Link>
                <Link
                  href="/about"
                  className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm text-ink/80 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pond"
                >
                  How it works
                </Link>
              </nav>
            </div>
          </header>

          <main id="main-content" className="flex-1">
            {children}
          </main>

          <footer className="no-print mt-16 border-t border-[rgba(15,31,26,0.1)]">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-ink/70 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <p>
                <span className="font-display text-ink">Mastermind</span> plans ·{" "}
                <span className="font-display text-ink">Workhorse</span> builds ·{" "}
                <span className="font-display text-alert">Devil&apos;s Advocate</span> checks
              </p>
              <p>
                Built with LangGraph and code guardrails.{" "}
                <Link
                  href="/about"
                  className="text-ink underline decoration-pond/40 underline-offset-4 hover:decoration-pond"
                >
                  How it works
                </Link>
              </p>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
