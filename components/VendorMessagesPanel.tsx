"use client";

import { useState } from "react";
import type { FinalPlan } from "@/lib/schemas/event";
import { buildVendorMessages } from "@/lib/client/vendorMessages";

interface VendorMessagesPanelProps {
  plan: FinalPlan;
}

type CopyState = "idle" | "copied" | "failed";

const COPY_LABELS: Record<CopyState, string> = {
  idle: "Copy",
  copied: "Copied",
  failed: "Copy failed",
};

/** Ready-to-send inquiry drafts for Caterer, Venue, and Decorator & AV. */
export default function VendorMessagesPanel({ plan }: VendorMessagesPanelProps) {
  const templates = buildVendorMessages(plan);
  const [copyStates, setCopyStates] = useState<Record<string, CopyState>>({});
  const [announcement, setAnnouncement] = useState("");

  const handleCopy = async (id: string, role: string, text: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      setCopyStates((prev) => ({ ...prev, [id]: "copied" }));
      setAnnouncement(`${role} message copied to clipboard.`);
    } catch {
      setCopyStates((prev) => ({ ...prev, [id]: "failed" }));
      setAnnouncement(`Could not copy ${role} message; select the text manually.`);
    }
  };

  return (
    <section
      aria-labelledby="vendor-messages-heading"
      className="no-print surface reveal-stagger p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="section-index bg-pond/10 text-pond">05</span>
          <h2
            id="vendor-messages-heading"
            className="font-display mt-3 text-3xl tracking-tight text-ink"
          >
            Vendor <span className="italic text-pond">Outreach</span>
          </h2>
          <p className="mt-1 text-sm text-ink/70">
            Ready-to-send inquiry drafts built strictly from your brief and budget lines.
          </p>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {templates.map((tpl) => {
          const state = copyStates[tpl.id] ?? "idle";
          const copyLabel = COPY_LABELS[state];
          return (
            <article
              key={tpl.id}
              className="flex flex-col justify-between rounded-2xl border border-[rgba(15,31,26,0.12)] bg-white/65 p-5"
            >
              <div>
                <h3 className="font-display text-xl text-ink">{tpl.role}</h3>
                <p className="mt-0.5 text-xs font-medium text-pond">{tpl.budgetLabel}</p>
                <p className="mt-3 text-sm leading-relaxed text-ink/85">{tpl.message}</p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[rgba(15,31,26,0.08)] pt-4">
                <button
                  type="button"
                  onClick={() => void handleCopy(tpl.id, tpl.role, tpl.message)}
                  aria-label={`Copy ${tpl.role} message`}
                  className="btn btn-secondary min-h-[44px] px-3.5 text-xs"
                >
                  {copyLabel}
                </button>
                <a
                  href={tpl.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Share ${tpl.role} message on WhatsApp`}
                  className="btn btn-secondary min-h-[44px] px-3.5 text-xs"
                >
                  WhatsApp
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
