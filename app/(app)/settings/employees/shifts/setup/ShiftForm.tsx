"use client";
import { useState } from "react";
import { saveStoreShift } from "../actions";

const PRESETS = [
  { name: "Opening", start: "06:00", end: "14:00" },
  { name: "Mid", start: "10:00", end: "18:00" },
  { name: "Closing", start: "14:00", end: "22:00" },
  { name: "Overnight", start: "22:00", end: "06:00" },
];

/** Add or edit one shift for a store: pick a preset or type your own, and how many people it needs. */
export function ShiftForm({
  storeId,
  shift,
  only,
}: {
  storeId: string;
  /** Set when the page shows one store only. */
  only?: boolean;
  shift?: { id: string; name: string; start: string; end: string; needed: number };
}) {
  const [name, setName] = useState(shift?.name ?? "");
  const [start, setStart] = useState(shift?.start ?? "");
  const [end, setEnd] = useState(shift?.end ?? "");
  const [needed, setNeeded] = useState(shift?.needed ?? 1);

  return (
    <form action={saveStoreShift} className="flex flex-col gap-3">
      <input type="hidden" name="store_id" value={storeId} />
      {only && <input type="hidden" name="only" value={storeId} />}
      {shift && <input type="hidden" name="id" value={shift.id} />}
      <input type="hidden" name="needed" value={needed} />
      {!shift && (
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => {
                setName(p.name);
                setStart(p.start);
                setEnd(p.end);
              }}
              className={`rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-bold ${name === p.name && start === p.start ? "border-ink bg-ink text-white" : "border-line"}`}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      <input name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, like Opening" required maxLength={30} className="field min-h-12 text-base" />
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <input type="time" name="start" value={start} onChange={(e) => setStart(e.target.value)} required className="field min-h-12 w-full min-w-0 px-2 text-center text-base" aria-label="Start" />
        <span className="text-muted">to</span>
        <input type="time" name="end" value={end} onChange={(e) => setEnd(e.target.value)} required className="field min-h-12 w-full min-w-0 px-2 text-center text-base" aria-label="End" />
      </div>
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-semibold">People needed</span>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => setNeeded((n) => Math.max(1, n - 1))} className="grid size-10 place-items-center rounded-xl bg-[#f1f0ec] text-lg font-bold" aria-label="Fewer">
            −
          </button>
          <span className="w-8 text-center font-heading text-lg font-bold tabular-nums">{needed}</span>
          <button type="button" onClick={() => setNeeded((n) => Math.min(5, n + 1))} className="grid size-10 place-items-center rounded-xl bg-[#f1f0ec] text-lg font-bold" aria-label="More">
            +
          </button>
        </span>
      </div>
      <button className="btn-secondary">{shift ? "Save" : "Add shift"}</button>
    </form>
  );
}
