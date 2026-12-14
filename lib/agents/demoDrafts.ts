/** Deterministic Demo Mode drafts for each agent, tailored to the event brief. */
import {
  type BudgetOutput,
  type ChecklistItem,
  type ChecklistOutput,
  type EventInput,
  type MastermindOutput,
  type ScheduleOutput,
  type ScheduleSlot,
} from "@/lib/schemas/event";
import { addMinutesToTime, getDaysUntilEvent } from "@/lib/dates";

/**
 * Builds deterministic Mastermind tasks tailored to the user's event input.
 */
export function buildDemoMastermind(input: EventInput): MastermindOutput {
  return {
    summary: `Decomposed "${input.eventType}" (${input.guests} guests on ${input.date} from ${input.startTime}${input.location ? ` in ${input.location}` : ""}) into 4 parallelizable workstreams within ${input.currency} ${input.budget.toLocaleString()}.`,
    tasks: [
      {
        id: "task-venue",
        area: "venue_timing",
        title: "Anchor venue flow & guest capacity",
        instructions: `Lock arrival, peak program, and load-out windows suited for ${input.guests} attendees.`,
        constraints: `Date: ${input.date}; guests arrive ${input.startTime}; capacity: ${input.guests}.${input.requirements ? " Honour the special requirements." : ""}`,
      },
      {
        id: "task-schedule",
        area: "schedule",
        title: "Build chronological run-of-show",
        instructions: `Draft non-overlapping 24h slots from guest arrival through wrap-up.`,
        constraints: `Zero slot overlaps; realistic transition buffers.`,
      },
      {
        id: "task-budget",
        area: "budget",
        title: "Allocate budget & contingency reserve",
        instructions: `Distribute ${input.currency} ${input.budget.toLocaleString()} across venue, catering, production, and reserve.`,
        constraints: `Sum <= ${input.budget} ${input.currency}; minimum 8% contingency.`,
      },
      {
        id: "task-checklist",
        area: "checklist",
        title: "Compile guest-scaled operations checklist",
        instructions: `Cover food, seating, venue logistics, AV, and safety scaled to ${input.guests} guests.`,
        constraints: `All quantities scaled to ${input.guests} pax.`,
      },
    ],
  };
}

/**
 * Generates an initial (Revision 0) or corrected (Revision >= 1) schedule, anchored on
 * the guest arrival time. Revision 0 intentionally contains a 15-minute overlap so
 * the Devil's Advocate send-back loop is genuinely triggered and resolved.
 */
export function buildDemoSchedule(input: EventInput, hasCritique: boolean): ScheduleOutput {
  const at = (minutes: number) => addMinutesToTime(input.startTime, minutes);
  // Offsets in minutes from guest arrival: [start, end] for draft and corrected plans.
  const programStart = hasCritique ? 60 : 45;
  const shift = hasCritique ? 15 : 0;

  const slots: ScheduleSlot[] = [
    {
      startTime: at(-60),
      endTime: at(0),
      title: "Crew Load-In & AV Soundcheck",
      owner: "Production Lead",
      notes: `Stage calibration and signage placement for ${input.guests} guests.`,
    },
    {
      startTime: at(0),
      endTime: at(60),
      title: "Guest Arrival & Welcome Refreshments",
      owner: "Hospitality Desk",
      notes: "Badge/list check-in and welcome drinks.",
    },
    {
      startTime: at(programStart),
      endTime: at(120 + shift),
      title: `${input.eventType} — Main Program`,
      owner: "Program Host",
      notes: hasCritique
        ? "Starts once arrival has finished, so the transition is clean."
        : "Core keynote/ceremony segment.",
    },
    {
      startTime: at(120 + shift),
      endTime: at(225 + shift),
      title: "Curated Dinner & Networking",
      owner: "Catering Lead",
      notes: `Seated/buffet service for ${input.guests} pax.`,
    },
    {
      startTime: at(225 + shift),
      endTime: at(270 + shift),
      title: "Closing Remarks & Guest Departure",
      owner: "Event Director",
      notes: "Transport dispatch and venue wrap-up.",
    },
  ];
  return { slots };
}

/**
 * Generates an initial (overspent, no contingency) or fixed budget split.
 */
export function buildDemoBudget(input: EventInput, hasCritique: boolean): BudgetOutput {
  const total = input.budget;
  if (!hasCritique) {
    return {
      items: [
        {
          category: "Venue & Spatial Styling",
          amount: Math.round(total * 0.42),
          percentage: 42,
          rationale: `Primary hall rental and floral/lighting setup for ${input.guests} guests.`,
        },
        {
          category: "Catering & Beverages",
          amount: Math.round(total * 0.44),
          percentage: 44,
          rationale: `Full-service dining and welcome refreshments.`,
        },
        {
          category: "AV, Staging & Documentation",
          amount: Math.round(total * 0.22),
          percentage: 22,
          rationale: "Sound, projection, and photography coverage.",
        },
      ],
      contingencyNote: "Initial draft omits dedicated reserve.",
    };
  }

  const venue = Math.round(total * 0.34);
  const catering = Math.round(total * 0.38);
  const av = Math.round(total * 0.14);
  const hospitality = Math.round(total * 0.06);
  const contingency = total - (venue + catering + av + hospitality);

  return {
    items: [
      {
        category: "Venue & Spatial Styling",
        amount: venue,
        percentage: 34,
        rationale: `Right-sized hall rental and minimal architectural lighting for ${input.guests} guests.`,
      },
      {
        category: "Catering & Beverages",
        amount: catering,
        percentage: 38,
        rationale: `Scaled menu and beverage service at ${(catering / Math.max(1, input.guests)).toFixed(0)} ${input.currency}/guest.`,
      },
      {
        category: "AV, Staging & Documentation",
        amount: av,
        percentage: 14,
        rationale: "Core sound, lighting rig, and photography.",
      },
      {
        category: "Guest Experience & Staffing",
        amount: hospitality,
        percentage: 6,
        rationale: "Check-in stewards, signage, and printed run-of-show.",
      },
      {
        category: "Contingency Reserve",
        amount: contingency,
        percentage: Math.round((contingency / total) * 100),
        rationale: "Protected 8% buffer for overtime or last-minute guest additions.",
      },
    ],
    contingencyNote: `8% contingency (${input.currency} ${contingency.toLocaleString()}) locked in reserve; total stays within budget.`,
  };
}

/**
 * Generates a guest-scaled operational checklist whose deadlines are all still
 * reachable (no deadline earlier than today), plus an item for special requirements.
 */
export function buildDemoChecklist(input: EventInput, hasCritique = true): ChecklistOutput {
  const daysLeft = getDaysUntilEvent(input.date);
  const due = (idealDaysBefore: number) => Math.min(idealDaysBefore, daysLeft);
  const bufferGuests = Math.ceil(input.guests * 1.1);
  const omitSafetyDraft = !hasCritique && input.eventType.toLowerCase().includes("stress test");

  const items: ChecklistItem[] = [
    {
      id: "chk-food",
      category: "food",
      task: `Lock catering menu, dietary tags, and hydration stations for ${input.guests} guests`,
      quantityHint: `${bufferGuests} portions (10% buffer)`,
      dueDaysBefore: due(14),
      priority: "essential",
    },
    {
      id: "chk-seating",
      category: "seating",
      task: `Finalize seating chart, table count, and accessible aisle spacing`,
      quantityHint: `${input.guests} seats + ${Math.max(2, Math.ceil(input.guests / 10))} tables`,
      dueDaysBefore: due(7),
      priority: "essential",
    },
    {
      id: "chk-venue",
      category: "venue",
      task: `Confirm venue power load, load-in access, and acoustic check${input.location ? ` at ${input.location}` : ""}`,
      quantityHint: "1 full walkthrough",
      dueDaysBefore: due(5),
      priority: "essential",
    },
    ...(omitSafetyDraft
      ? []
      : [
          {
            id: "chk-safety",
            category: "safety" as const,
            task: `Verify emergency egress signage, first-aid kit, and crowd stewards`,
            quantityHint: `${Math.max(1, Math.ceil(input.guests / 50))} stewards + 1 med kit`,
            dueDaysBefore: due(3),
            priority: "essential" as const,
          },
        ]),
    {
      id: "chk-av",
      category: "av_tech",
      task: `Test microphones, presentation deck backup, and ambient lighting cues`,
      quantityHint: "2 wireless mics + backup USB",
      dueDaysBefore: due(1),
      priority: "recommended",
    },
    {
      id: "chk-guest",
      category: "guest_exp",
      task: `Prepare check-in roster, wayfinding cards, and departure coordination`,
      quantityHint: `${input.guests} guest passes`,
      dueDaysBefore: due(1),
      priority: "recommended",
    },
  ];

  if (input.requirements) {
    items.push({
      id: "chk-requirements",
      category: "guest_exp",
      task: `Confirm every special requirement with vendors: ${input.requirements}`.slice(0, 200),
      quantityHint: `All ${input.guests} guests covered`,
      dueDaysBefore: due(10),
      priority: "essential",
    });
  }

  return { items };
}
