import {
  CURRENCY_SYMBOLS,
  EVENT_INPUT_LIMITS,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
} from "@/lib/schemas/event";
import { budgetPerGuest } from "@/lib/client/eventForm";
import FormField from "@/components/FormField";

interface BudgetFieldProps {
  budget: string;
  currency: CurrencyCode;
  /** Guest count as typed, for the per-guest hint. */
  guests: string;
  error?: string;
  onBudgetChange: (budget: string) => void;
  onCurrencyChange: (currency: CurrencyCode) => void;
}

/** Total budget with its currency, and a live per-guest estimate as the hint. */
export default function BudgetField({
  budget,
  currency,
  guests,
  error,
  onBudgetChange,
  onCurrencyChange,
}: BudgetFieldProps) {
  const symbol = CURRENCY_SYMBOLS[currency].trim();
  const perGuest = budgetPerGuest(budget, guests);
  return (
    <FormField
      id="event-budget"
      label={`Total budget (${symbol})`}
      error={error}
      hint={
        perGuest !== null
          ? `≈ ${symbol}${perGuest.toLocaleString()} per guest`
          : "Everything included: venue, food, staff, extras."
      }
      className="md:col-span-5"
    >
      {(control) => (
        <div className="flex items-stretch gap-2">
          <label htmlFor="event-currency" className="sr-only">
            Currency
          </label>
          <select
            id="event-currency"
            value={currency}
            onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)}
            className="field font-mono-tech w-[5.75rem] shrink-0 text-sm"
          >
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <input
            {...control}
            type="number"
            required
            min={EVENT_INPUT_LIMITS.budgetMin}
            max={EVENT_INPUT_LIMITS.budgetMax}
            step="any"
            inputMode="decimal"
            value={budget}
            onChange={(e) => onBudgetChange(e.target.value)}
            className="field tabular-nums"
          />
        </div>
      )}
    </FormField>
  );
}
