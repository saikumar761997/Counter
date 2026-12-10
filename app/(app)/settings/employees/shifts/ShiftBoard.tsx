"use client";
import { useState } from "react";
import { setDayShift } from "../people-actions";

export type BoardStore = { id: string; short: string; dot: string; bg: string; fg: string; home?: boolean };
export type BoardPerson = { id: string; name: string; home: string | null; color: { bg: string; fg: string }; minutes: number };
export type BoardShift = { user_id: string; store_id: string; weekday: number; start: string; end: string };

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const PRESETS = [
  { label: "Morning", start: "06:00", end: "14:00" },
  { label: "Evening", start: "14:00", end: "22:00" },
  { label: "Overnight", start: "22:00", end: "06:00" },
];

/** "14:00" -> "2p", "06:30" -> "6:30a" */
function t12(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

export function ShiftBoard({
  stores,
  people,
  shifts,
  todayIdx,
}: {
  stores: BoardStore[];
  people: BoardPerson[];
  shifts: BoardShift[];
  todayIdx: number;
}) {
  const [open, setOpen] = useState<{ person: BoardPerson; day: number } | null>(null);
  const storeBy = new Map(stores.map((s) => [s.id, s]));
  const cell = new Map(shifts.map((s) => [`${s.user_id}:${s.weekday}`, s]));

  return (
    <>
      <div className="card overflow-hidden px-2 pt-3 pb-1">
        <div className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))] gap-1">
          <span />
          {DAY_LETTERS.map((d, i) => (
            <span key={i} className={`text-center text-[11px] font-bold ${i === todayIdx ? "text-accent" : "text-faint"}`}>
              {d}
            </span>
          ))}
          <span />
          {DAY_LETTERS.map((_, i) => (
            <span key={i} className="flex flex-wrap justify-center gap-[2px] pt-1 pb-2" aria-hidden>
              {stores.map((s) =>
                shifts.some((x) => x.weekday === i && x.store_id === s.id) ? (
                  <span key={s.id} className="size-1.5 rounded-full" style={{ background: s.dot }} />
                ) : (
                  <span key={s.id} className="size-1.5 rounded-full border-[1.5px] border-[#d92d20] bg-white" />
                ),
              )}
            </span>
          ))}
        </div>

        {people.map((p) => (
          <div key={p.id} className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))] items-center gap-1 border-t border-[#f0f1f4] py-1.5">
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold"
                style={{ background: p.color.bg, color: p.color.fg }}
              >
                {p.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[12.5px] leading-tight font-bold">{p.name.split(" ")[0]}</span>
                <span className={`block text-[10.5px] font-semibold ${p.minutes > 40 * 60 ? "text-amber" : "text-faint"}`}>
                  {Math.round(p.minutes / 6) / 10}h
                </span>
              </span>
            </span>
            {DAY_LETTERS.map((_, i) => {
              const s = cell.get(`${p.id}:${i}`);
              const st = s ? storeBy.get(s.store_id) : undefined;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setOpen({ person: p, day: i })}
                  aria-label={`${p.name}, ${DAY_NAMES[i]}: ${s && st ? `${st.short} ${t12(s.start)} to ${t12(s.end)}` : "off"}`}
                  className={`flex h-11 min-w-0 flex-col items-center justify-center rounded-[10px] text-[10px] leading-[1.15] font-bold transition active:scale-95 ${
                    s ? "" : "border-[1.5px] border-dashed border-[#e4e7ec] text-[#d0d5dd]"
                  }`}
                  style={s && st ? { background: st.bg, color: st.fg } : undefined}
                >
                  {s && st ? (
                    <>
                      <span className="text-[11.5px] font-extrabold">{st.short.charAt(0)}</span>
                      <span>{t12(s.start)}</span>
                      <span>{t12(s.end)}</span>
                    </>
                  ) : (
                    "·"
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {people.length === 0 && <p className="px-2 py-4 text-muted">Add people first, then plan their week here.</p>}
      </div>

      {open && (
        <Sheet
          key={`${open.person.id}:${open.day}`}
          person={open.person}
          day={open.day}
          current={cell.get(`${open.person.id}:${open.day}`)}
          stores={stores}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function Sheet({
  person,
  day,
  current,
  stores,
  onClose,
}: {
  person: BoardPerson;
  day: number;
  current: BoardShift | undefined;
  stores: BoardStore[];
  onClose: () => void;
}) {
  const [store, setStore] = useState(current?.store_id ?? person.home ?? stores[0]?.id ?? "");
  const [start, setStart] = useState(current?.start ?? "06:00");
  const [end, setEnd] = useState(current?.end ?? "14:00");
  const preset = PRESETS.find((p) => p.start === start && p.end === end);
  const [custom, setCustom] = useState(!preset);
  const now = current ? stores.find((s) => s.id === current.store_id) : undefined;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-[#0e1116]/35" />
      <form
        action={setDayShift}
        onSubmit={() => setTimeout(onClose, 0)}
        className="pop-in relative mx-auto w-full max-w-md rounded-t-[26px] bg-white px-5 pt-2.5 pb-[max(env(safe-area-inset-bottom),20px)]"
      >
        <input type="hidden" name="user_id" value={person.id} />
        <input type="hidden" name="weekday" value={day} />
        <input type="hidden" name="store_id" value={store} />
        <input type="hidden" name="start" value={start} />
        <input type="hidden" name="end" value={end} />
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#e4e7ec]" />
        <h2 className="font-heading text-xl font-bold">
          {person.name.split(" ")[0]} · {DAY_NAMES[day]}
        </h2>
        <p className="text-sm text-muted">{current && now ? `Now ${now.short} ${t12(current.start)}–${t12(current.end)}` : "Off now"}</p>

        <p className="mt-4 mb-2 text-xs font-bold tracking-wider text-muted uppercase">Where</p>
        <div className="grid grid-cols-2 gap-2">
          {stores.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStore(s.id)}
              className={`flex min-h-13 items-center gap-2 rounded-2xl border-[1.5px] px-3 text-left font-bold ${store === s.id ? "" : "border-line"}`}
              style={store === s.id ? { borderColor: s.dot, background: s.bg } : undefined}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.dot }} />
              <span className="min-w-0">
                <span className="block truncate">{s.short}</span>
                {s.id === person.home && <span className="block text-xs font-semibold text-muted">home</span>}
              </span>
            </button>
          ))}
        </div>

        <p className="mt-4 mb-2 text-xs font-bold tracking-wider text-muted uppercase">When</p>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => {
            const on = !custom && p.start === start && p.end === end;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setCustom(false);
                  setStart(p.start);
                  setEnd(p.end);
                }}
                className={`rounded-2xl border-[1.5px] px-3 py-2.5 text-left font-bold ${on ? "border-ink bg-ink text-white" : "border-line"}`}
              >
                {t12(p.start)} – {t12(p.end)}
                <span className={`block text-xs font-semibold ${on ? "text-[#c7cbd3]" : "text-faint"}`}>{p.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setCustom(true)}
            className={`rounded-2xl border-[1.5px] px-3 py-2.5 text-left font-bold ${custom ? "border-ink bg-ink text-white" : "border-line"}`}
          >
            Other times
            <span className={`block text-xs font-semibold ${custom ? "text-[#c7cbd3]" : "text-faint"}`}>pick start / end</span>
          </button>
        </div>
        {custom && (
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="field min-h-12 w-full min-w-0 px-2 text-center text-base" aria-label="Start" />
            <span className="text-muted">to</span>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="field min-h-12 w-full min-w-0 px-2 text-center text-base" aria-label="End" />
          </div>
        )}

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <button name="off" value="1" className="min-h-11 rounded-xl bg-[#f2f4f7] text-[13px] font-bold text-[#344054]">
            Off this day
          </button>
          <button name="apply" value="weekdays" className="min-h-11 rounded-xl bg-[#f2f4f7] text-[13px] font-bold text-[#344054]">
            Save for Mon–Fri
          </button>
        </div>
        <button name="apply" value="day" className="btn-primary mt-3.5 w-full">
          Save
        </button>
      </form>
    </div>
  );
}
