import Link from "next/link";
import { STEP_LABEL, type Step } from "@/lib/close-data";

const BAR: Step[] = ["pos", "bins", "cash", "cartons"];

export function WizardHeader({ step, storeName }: { step: Step; storeName: string }) {
  const at = BAR.indexOf(step);
  const n = at >= 0 ? at + 1 : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">
          Closing {storeName}
          {n ? ` · Step ${n} of 4` : ""}
        </p>
        <Link href="/" className="btn-ghost -mr-3 text-sm">Exit</Link>
      </div>
      <div className="flex gap-1" aria-hidden>
        {BAR.map((s, i) => (
          <span
            key={s}
            className={`h-2 flex-1 rounded-full ${at === -1 || i <= at ? "bg-accent" : "bg-line"}`}
          />
        ))}
      </div>
      <h1 className="font-heading text-2xl font-bold">{STEP_LABEL[step]}</h1>
    </div>
  );
}

/** Sticky Back / Next. Both submit the form so the draft is saved either way. */
export function WizardNav({ showBack = true, nextLabel = "Next" }: { showBack?: boolean; nextLabel?: string }) {
  return (
    <div className="sticky bottom-0 -mx-5 mt-2 flex gap-3 border-t border-line bg-white px-5 py-3">
      {showBack && (
        <button name="dir" value="back" formNoValidate className="btn-secondary flex-1">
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
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-xl text-muted">$</span>
        <input
          name={name}
          defaultValue={cents === null || cents === undefined ? "" : (cents / 100).toFixed(2)}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="next"
          className="field w-full pl-9 font-heading"
          placeholder="0.00"
        />
      </div>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}
