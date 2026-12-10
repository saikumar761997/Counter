import Link from "next/link";
import { NAV_STEPS, NEXT_LABEL, STEP_LABEL, type Step } from "@/lib/close-data";

const BAR: Step[] = NAV_STEPS.filter((s) => s !== "review");

export function WizardHeader({ step, storeName, inForm = true }: { step: Step; storeName: string; inForm?: boolean }) {
  const s = step === "photos" ? "checklist" : step;
  const at = BAR.indexOf(s);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-medium text-muted">
          Closing {storeName} · {at >= 0 ? `${at + 1} of ${BAR.length}` : "Review"}
        </p>
        {inForm ? (
          <button name="dir" value="exit" formNoValidate className="-mr-2 min-h-11 shrink-0 px-2 text-[15px] font-semibold whitespace-nowrap text-muted">
            Save &amp; exit
          </button>
        ) : (
          <Link href="/" className="-mr-2 flex min-h-11 items-center px-2 text-[15px] font-semibold text-muted">
            Exit
          </Link>
        )}
      </div>
      <div className="flex gap-1" aria-hidden>
        {BAR.map((b, i) => (
          <span key={b} className={`h-1.5 flex-1 rounded-full transition-colors ${at === -1 || i <= at ? "bg-ink" : "bg-[#e4e7ec]"}`} />
        ))}
      </div>
      {at >= 0 && <h1 className="mt-2 font-heading text-[26px] leading-tight font-bold">{STEP_LABEL[s]}</h1>}
    </div>
  );
}

/** The step after this one, for the Next button ("Next: Cash"). */
export function nextLabel(step: Step): string {
  const s = step === "photos" ? "checklist" : step;
  const n = NAV_STEPS[NAV_STEPS.indexOf(s) + 1];
  return n === "review" ? "See result" : `Next: ${NEXT_LABEL[n]}`;
}

/** Sticky Back / Next. Both submit the form so the draft is saved either way. */
export function WizardNav({ showBack = true, nextLabel = "Next" }: { showBack?: boolean; nextLabel?: string }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 mt-2 flex gap-3 border-t border-line bg-white/95 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur">
      {showBack && (
        <button name="dir" value="back" formNoValidate className="btn-secondary min-h-14 flex-1">
          Back
        </button>
      )}
      <button name="dir" value="next" className="btn-primary flex-[2]">
        {nextLabel}
      </button>
    </div>
  );
}

export function MoneyField({
  name,
  label,
  cents,
  hint,
}: {
  name: string;
  label: string;
  cents: number | null | undefined;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-[#344054]">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-xl text-faint">$</span>
        <input
          name={name}
          defaultValue={cents === null || cents === undefined ? "" : (cents / 100).toFixed(2)}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          className="field w-full pl-9 font-heading font-semibold tabular-nums"
          placeholder="0.00"
        />
      </div>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}
