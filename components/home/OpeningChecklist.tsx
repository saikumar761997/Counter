"use client";
import { useState, useTransition } from "react";
import { Check, Sparkles } from "lucide-react";
import { setOpeningTask } from "@/app/(app)/time/actions";

type Task = { id: string; label: string };

/** Opening checklist: taps save in the background, so it feels instant. */
export function OpeningChecklist({ tasks, done, entryId, storeId }: { tasks: Task[]; done: string[]; entryId: string; storeId: string }) {
  const [on, setOn] = useState<Set<string>>(() => new Set(done));
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  const n = tasks.filter((t) => on.has(t.id)).length;

  function toggle(t: Task) {
    const next = !on.has(t.id);
    if ("vibrate" in navigator) navigator.vibrate?.(6);
    setOn((s) => {
      const c = new Set(s);
      if (next) c.add(t.id);
      else c.delete(t.id);
      return c;
    });
    start(async () => {
      const r = await setOpeningTask({ taskId: t.id, entryId, storeId, label: t.label, done: next }).catch(() => ({ ok: false }));
      if (!r.ok) {
        setFailed(true);
        setOn((s) => {
          const c = new Set(s);
          if (next) c.delete(t.id);
          else c.add(t.id);
          return c;
        });
      } else setFailed(false);
    });
  }

  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="section-title">Opening checklist</h2>
        <span className="text-sm font-semibold text-muted">
          {n} of {tasks.length}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#e4e7ec]">
        <div className="h-full rounded-full bg-[#12b76a] transition-[width] duration-300" style={{ width: `${(n / tasks.length) * 100}%` }} />
      </div>
      <div className="card overflow-hidden">
        {tasks.map((t, i) => {
          const ticked = on.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => toggle(t)}
              aria-pressed={ticked}
              className={`flex min-h-14 w-full items-center gap-3 px-4 text-left transition active:bg-black/[0.03] ${i ? "border-t border-[#f0f1f4]" : ""}`}
            >
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-lg border-2 transition ${
                  ticked ? "border-[#12b76a] bg-[#12b76a] text-white" : "border-[#d0d5dd]"
                }`}
              >
                {ticked && <Check size={14} strokeWidth={3.2} aria-hidden />}
              </span>
              <span className={ticked ? "text-faint line-through" : "font-medium"}>{t.label}</span>
            </button>
          );
        })}
      </div>
      {failed && <p className="text-sm font-medium text-warn">Couldn&apos;t save that tap. Check the signal and try again.</p>}
      {n === tasks.length && (
        <p className="pop-in flex items-center gap-2 rounded-xl bg-[#ecfdf3] px-4 py-3 text-sm font-semibold text-ok">
          <Sparkles size={18} aria-hidden /> Store&apos;s ready. Thank you!
        </p>
      )}
    </section>
  );
}
