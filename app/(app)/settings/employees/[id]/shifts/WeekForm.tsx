"use client";
import { useState } from "react";
import { saveWeekShifts } from "../../people-actions";

type Day = { store: string; start: string; end: string };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Seven rows: pick a store (or Off) and times. "Copy to every day" fills the rest from the first working day. */
export function WeekForm({
  id,
  stores,
  initial,
  homeStore,
}: {
  id: string;
  stores: { id: string; name: string }[];
  initial: Day[];
  homeStore: string | null;
}) {
  const [days, setDays] = useState<Day[]>(initial);
  const set = (i: number, patch: Partial<Day>) => setDays((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const first = days.find((d) => d.store);

  return (
    <form action={saveWeekShifts} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
        {days.map((d, i) => (
          <li key={i} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="w-24 shrink-0 font-semibold">{DAYS[i]}</span>
              <select
                name={`store_${i}`}
                value={d.store}
                onChange={(e) =>
                  set(i, { store: e.target.value, start: d.start || first?.start || "06:00", end: d.end || first?.end || "14:00" })
                }
                className="field min-h-11 w-full min-w-0 flex-1 bg-white py-0 text-lg"
              >
                <option value="">Off</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.id === homeStore ? " (home)" : ""}
                  </option>
                ))}
              </select>
            </div>
            {d.store && (
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <input type="time" name={`start_${i}`} value={d.start} onChange={(e) => set(i, { start: e.target.value })} className="field min-h-11 w-full min-w-0 px-2 py-0 text-center text-base" required aria-label={`${DAYS[i]} start`} />
                <span className="text-muted">to</span>
                <input type="time" name={`end_${i}`} value={d.end} onChange={(e) => set(i, { end: e.target.value })} className="field min-h-11 w-full min-w-0 px-2 py-0 text-center text-base" required aria-label={`${DAYS[i]} end`} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {first && (
        <button
          type="button"
          onClick={() => setDays((ds) => ds.map((x) => (x.store ? { ...x, start: first.start, end: first.end } : x)))}
          className="btn-ghost text-sm text-accent"
        >
          Same times on every working day
        </button>
      )}
      <p className="px-1 text-[13px] text-muted">
        Picking another store lets them clock in there too. An end time earlier than the start runs past midnight.
      </p>
      <button className="btn-primary">Save shifts</button>
    </form>
  );
}
