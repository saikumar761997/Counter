"use client";
import { useState } from "react";
import { Check, PartyPopper } from "lucide-react";

type Task = { id: string; label: string };

/** Closing checklist: tap a row to tick it. A small thank-you when everything's done. */
export function ChecklistStep({ tasks, done }: { tasks: Task[]; done: string[] }) {
  const [on, setOn] = useState<Set<string>>(() => new Set(done));
  const n = tasks.filter((t) => on.has(t.id)).length;
  const all = n === tasks.length;
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="section-title">Closing checklist</h2>
        <span className="text-sm font-semibold text-muted">
          {n} of {tasks.length}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#e6e4df]">
        <div className="h-full rounded-full bg-[#12b76a] transition-[width] duration-300" style={{ width: `${(n / tasks.length) * 100}%` }} />
      </div>
      <div className="card overflow-hidden">
        {tasks.map((t, i) => {
          const ticked = on.has(t.id);
          return (
            <label key={t.id} className={`flex min-h-14 cursor-pointer items-center gap-3 px-4 ${i ? "border-t border-[#f1f0ec]" : ""}`}>
              <input type="hidden" name="task" value={t.id} />
              <input type="hidden" name={`label_${t.id}`} value={t.label} />
              <input
                type="checkbox"
                name={`done_${t.id}`}
                checked={ticked}
                onChange={(e) =>
                  setOn((s) => {
                    const next = new Set(s);
                    if (e.target.checked) next.add(t.id);
                    else next.delete(t.id);
                    return next;
                  })
                }
                className="peer sr-only"
              />
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-lg border-2 transition peer-focus-visible:ring-4 peer-focus-visible:ring-accent/20 ${
                  ticked ? "border-[#12b76a] bg-[#12b76a] text-white" : "border-[#d9d6cf]"
                }`}
              >
                {ticked && <Check size={14} strokeWidth={3.2} aria-hidden />}
              </span>
              <span className={ticked ? "text-faint line-through" : "font-medium"}>{t.label}</span>
            </label>
          );
        })}
      </div>
      {all && (
        <p className="pop-in flex items-center gap-2 rounded-xl bg-[#ecfdf3] px-4 py-3 text-sm font-semibold text-ok">
          <PartyPopper size={18} aria-hidden /> All done. Thank you!
        </p>
      )}
    </section>
  );
}
