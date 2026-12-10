"use client";
import { useState } from "react";
import Link from "next/link";
import { MessageSquare, Phone } from "lucide-react";
import { addLeave, putOn, removeLeave, takeOff } from "./actions";

type Color = { bg: string; fg: string };
export type DayPerson = {
  id: string;
  name: string;
  phone: string | null;
  color: Color;
  weekMin: number;
  onLeave: boolean;
  leaveId: string | null;
  oneDay: boolean;
  /** "2:00 PM" when they clocked in for this shift. */
  clockedIn: string | null;
};
export type DayCandidate = {
  id: string;
  name: string;
  phone: string | null;
  color: Color;
  status: "free" | "busy" | "leave";
  why: string;
  knowsStore: boolean;
  weekMin: number;
  overtime: boolean;
  best: boolean;
};
export type DayShift = { id: string; name: string; times: string; needed: number; gaps: number; people: DayPerson[]; candidates: DayCandidate[] };
export type DayStore = { id: string; name: string; dot: string; bg: string; fg: string; gaps: number; shifts: DayShift[] };

type Ctx = { day: string; dayLabel: string; weekdayName: string; /** Where to land after a change (defaults to the Schedule page). */ back?: string };
type Open =
  | { kind: "fill"; store: DayStore; shift: DayShift; replace?: DayPerson }
  | { kind: "confirm"; store: DayStore; shift: DayShift; who: DayCandidate; replace?: DayPerson }
  | { kind: "person"; store: DayStore; shift: DayShift; who: DayPerson };

const first = (n: string) => n.split(" ")[0];
const hours = (m: number) => `${Math.round(m / 6) / 10}h`;

function Avatar({ name, color, size = 28 }: { name: string; color: Color; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-extrabold"
      style={{ width: size, height: size, fontSize: size * 0.4, background: color.bg, color: color.fg }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

export function ScheduleDay({ day, dayLabel, weekdayName, back, stores }: Ctx & { stores: DayStore[] }) {
  const [open, setOpen] = useState<Open | null>(null);
  const ctx = { day, dayLabel, weekdayName, back };
  const close = () => setOpen(null);

  return (
    <>
      {stores.map((store) => (
        <section key={store.id} className="card overflow-hidden">
          <div className="flex items-center gap-2 px-4 pt-3 pb-1.5">
            <span className="size-2.5 rounded-full" style={{ background: store.dot }} />
            <h2 className="font-heading text-[16px] font-extrabold">{store.name}</h2>
            <span className={`ml-auto text-[12.5px] font-bold ${store.gaps ? "text-[#d92d20]" : "text-ok"}`}>
              {store.shifts.length === 0 ? "" : store.gaps ? `${store.gaps} gap${store.gaps === 1 ? "" : "s"}` : "✓ covered"}
            </span>
          </div>
          {store.shifts.map((shift) => (
            <div key={shift.id} className="flex gap-3 border-t border-[#f2f4f7] px-4 py-2">
              <span className="w-[66px] shrink-0 pt-1.5 text-[12px] leading-tight font-bold text-muted">
                {shift.name}
                <span className="block font-semibold text-faint">{shift.times}</span>
                {shift.needed > 1 && <span className="block font-semibold text-faint">needs {shift.needed}</span>}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                {shift.people.map((p) =>
                  p.onLeave ? (
                    <div key={p.id} className="flex items-center justify-between rounded-xl border-[1.5px] border-dashed border-[#fda29b] bg-[#fffbfa] py-1 pr-1 pl-2.5">
                      <button type="button" onClick={() => setOpen({ kind: "person", store, shift, who: p })} className="min-w-0 text-left text-[13.5px] font-bold">
                        <span className="text-faint line-through">{first(p.name)}</span>
                        <span className="ml-1.5 rounded-md bg-[#fffaeb] px-1.5 py-0.5 text-[11px] text-[#b54708]">leave</span>
                      </button>
                      <button type="button" onClick={() => setOpen({ kind: "fill", store, shift })} className="rounded-lg bg-[#d92d20] px-3 py-1.5 text-[12.5px] font-bold text-white">
                        Fill
                      </button>
                    </div>
                  ) : (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setOpen({ kind: "person", store, shift, who: p })}
                      className="flex min-h-9 items-center gap-2 text-left text-[14.5px] font-bold active:opacity-60"
                    >
                      <Avatar name={p.name} color={p.color} />
                      <span className="truncate">{p.name}</span>
                      {p.oneDay && <span className="rounded-md bg-[#f2f4f7] px-1.5 py-0.5 text-[11px] font-semibold text-muted">this day</span>}
                      {p.clockedIn && <span className="rounded-md bg-[#ecfdf3] px-1.5 py-0.5 text-[11px] font-semibold text-ok">in {p.clockedIn}</span>}
                    </button>
                  ),
                )}
                {Array.from({ length: Math.max(0, shift.gaps - shift.people.filter((p) => p.onLeave).length) }, (_, i) => (
                  <button
                    key={`gap${i}`}
                    type="button"
                    onClick={() => setOpen({ kind: "fill", store, shift })}
                    className="flex items-center justify-between rounded-xl border-[1.5px] border-dashed border-[#fda29b] bg-[#fffbfa] py-1 pr-1 pl-2.5 text-[13.5px] font-bold text-[#d92d20]"
                  >
                    Nobody yet
                    <span className="rounded-lg bg-[#d92d20] px-3 py-1.5 text-[12.5px] text-white">Fill</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {store.shifts.length === 0 && (
            <Link href="/settings/employees/shifts/setup" className="block border-t border-[#f2f4f7] px-4 py-3 text-[14px] font-semibold text-accent">
              Set shift times for {store.name}
            </Link>
          )}
        </section>
      ))}
      {stores.length === 0 && <p className="card px-4 py-3.5 text-muted">No stores to schedule.</p>}

      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <button type="button" aria-label="Close" onClick={close} className="absolute inset-0 bg-[#0e1116]/40" />
          <div className="pop-in relative mx-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] bg-white px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),20px)]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#e4e7ec]" />
            {open.kind === "fill" && <FillSheet {...ctx} o={open} onPick={(who) => setOpen({ kind: "confirm", store: open.store, shift: open.shift, who, replace: open.replace })} />}
            {open.kind === "confirm" && <ConfirmSheet {...ctx} o={open} onDone={close} />}
            {open.kind === "person" && (
              <PersonSheet {...ctx} o={open} onSwap={() => setOpen({ kind: "fill", store: open.store, shift: open.shift, replace: open.who })} onDone={close} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function smsHref(phone: string, body: string): string {
  return `sms:${phone}?&body=${encodeURIComponent(body)}`;
}

function FillSheet({ dayLabel, o, onPick }: Ctx & { o: Extract<Open, { kind: "fill" }>; onPick: (c: DayCandidate) => void }) {
  const free = o.shift.candidates.filter((c) => c.status === "free");
  const busy = o.shift.candidates.filter((c) => c.status === "busy");
  const leave = o.shift.candidates.filter((c) => c.status === "leave" && c.id !== o.replace?.id);
  const ask = (c: DayCandidate) => `Hi ${first(c.name)}, can you cover ${o.store.name} ${o.shift.name.toLowerCase()} on ${dayLabel}, ${o.shift.times}?`;

  return (
    <>
      <h2 className="font-heading text-[19px] font-bold">
        {o.store.name} · {o.shift.name}
      </h2>
      <p className="text-[14px] font-semibold text-muted">
        {dayLabel} · {o.shift.times}
        {o.replace ? ` · instead of ${first(o.replace.name)}` : ""}
      </p>
      <p className="mt-3.5 mb-2 text-[11.5px] font-extrabold tracking-wider text-muted uppercase">Who can take it</p>
      {free.length === 0 && <p className="rounded-2xl bg-[#f2f4f7] px-3 py-3 text-[14px] text-muted">Nobody is free at that time.</p>}
      <ul className="flex flex-col gap-2">
        {free.map((c) => (
          <li key={c.id} className={`flex items-center gap-2.5 rounded-2xl border-[1.5px] px-3 py-2.5 ${c.best ? "border-ok bg-[#f6fef9]" : "border-line"}`}>
            <Avatar name={c.name} color={c.color} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-extrabold">
                {first(c.name)}
                {c.best && <span className="ml-1.5 rounded-md bg-[#ecfdf3] px-1.5 py-0.5 text-[10.5px] text-ok">Best pick</span>}
                {c.overtime && <span className="ml-1.5 rounded-md bg-[#fffaeb] px-1.5 py-0.5 text-[10.5px] text-[#b54708]">overtime</span>}
              </span>
              <span className="block text-[12px] font-semibold text-[#475467]">
                {c.why}
                {c.knowsStore ? ` · knows ${o.store.name}` : ""} · {hours(c.weekMin)} this week
              </span>
            </span>
            {c.phone && (
              <a href={smsHref(c.phone, ask(c))} className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f2f4f7]" aria-label={`Text ${first(c.name)}`}>
                <MessageSquare size={16} aria-hidden />
              </a>
            )}
            <button type="button" onClick={() => onPick(c)} className="h-9 shrink-0 rounded-xl bg-ink px-3 text-[13px] font-extrabold text-white">
              Put on
            </button>
          </li>
        ))}
      </ul>
      {(busy.length > 0 || leave.length > 0) && (
        <p className="mt-2.5 text-[12.5px] font-semibold text-faint">
          {busy.length > 0 && `Busy: ${busy.map((c) => `${first(c.name)} (${c.why})`).join(", ")}`}
          {busy.length > 0 && leave.length > 0 && " · "}
          {leave.length > 0 && `On leave: ${leave.map((c) => first(c.name)).join(", ")}`}
        </p>
      )}
      {free.some((c) => c.phone) && <p className="mt-2 text-[12.5px] text-muted">💬 opens a text asking them to cover. Tap Put on once they say yes.</p>}
    </>
  );
}

function Repeat({ weekdayName, dayLabel, value, onChange }: { weekdayName: string; dayLabel: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#f2f4f7] p-1">
      {[
        ["day", `Just ${dayLabel.replace(/^\w+ /, "")}`],
        ["week", `Every ${weekdayName}`],
      ].map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded-xl py-2.5 text-[14px] font-extrabold ${value === v ? "bg-white text-ink shadow-[0_1px_3px_rgba(16,24,40,0.12)]" : "text-[#475467]"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ConfirmSheet({ day, dayLabel, weekdayName, back, o, onDone }: Ctx & { o: Extract<Open, { kind: "confirm" }>; onDone: () => void }) {
  const [repeat, setRepeat] = useState("day");
  return (
    <form action={putOn} onSubmit={() => setTimeout(onDone, 0)}>
      {back && <input type="hidden" name="back" value={back} />}
      <input type="hidden" name="shift_id" value={o.shift.id} />
      <input type="hidden" name="user_id" value={o.who.id} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="repeat" value={repeat} />
      {o.replace && <input type="hidden" name="replace_user_id" value={o.replace.id} />}
      <h2 className="font-heading text-[19px] font-bold">
        Put {first(o.who.name)} on {o.store.name} {o.shift.name.toLowerCase()}?
      </h2>
      <p className="text-[14px] font-semibold text-muted">
        {o.shift.times}
        {o.replace ? ` · instead of ${first(o.replace.name)}` : ""}
      </p>
      {o.who.overtime && <p className="mt-2 text-[13px] font-semibold text-[#b54708]">This puts {first(o.who.name)} over 40 hours this week.</p>}
      <p className="mt-4 mb-2 text-[11.5px] font-extrabold tracking-wider text-muted uppercase">How often</p>
      <Repeat weekdayName={weekdayName} dayLabel={dayLabel} value={repeat} onChange={setRepeat} />
      <button className="btn-primary mt-4 w-full">Put {first(o.who.name)} on</button>
    </form>
  );
}

function PersonSheet({ day, dayLabel, weekdayName, back, o, onSwap, onDone }: Ctx & { o: Extract<Open, { kind: "person" }>; onSwap: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"menu" | "leave" | "off">("menu");
  const [repeat, setRepeat] = useState("day");
  const p = o.who;
  const name = first(p.name);

  return (
    <>
      <h2 className="font-heading text-[19px] font-bold">
        {name} · {o.store.name} {o.shift.name.toLowerCase()}
      </h2>
      <p className="text-[14px] font-semibold text-muted">
        {dayLabel} · {o.shift.times}
        {p.onLeave ? " · on leave" : ""}
      </p>

      {mode === "menu" && (
        <ul className="mt-2">
          {p.onLeave && p.leaveId ? (
            <li>
              <form action={removeLeave} onSubmit={() => setTimeout(onDone, 0)}>
      {back && <input type="hidden" name="back" value={back} />}
                <input type="hidden" name="leave_id" value={p.leaveId} />
                <input type="hidden" name="day" value={day} />
                <button className="w-full text-left">
                  <Row icon="↩︎" title="Back from leave" sub={`Cancel ${name}'s leave`} />
                </button>
              </form>
            </li>
          ) : (
            <li>
              <button type="button" onClick={() => setMode("leave")} className="w-full text-left">
                <Row icon="🌴" title="Mark on leave" sub="Pick the days. Their shifts turn red to fill." />
              </button>
            </li>
          )}
          <li>
            <button type="button" onClick={onSwap} className="w-full text-left">
              <Row icon="🔁" title="Swap with someone" sub="Shows who's free, like Fill" />
            </button>
          </li>
          {p.phone && (
            <li className="flex gap-2 border-t border-[#f2f4f7] py-3">
              <a href={`tel:${p.phone}`} className="btn-secondary flex-1">
                <Phone size={16} aria-hidden /> Call {name}
              </a>
              <a href={`sms:${p.phone}`} className="btn-secondary flex-1">
                <MessageSquare size={16} aria-hidden /> Text
              </a>
            </li>
          )}
          <li>
            <button type="button" onClick={() => setMode("off")} className="w-full text-left">
              <Row icon="✕" title="Take off this shift" danger />
            </button>
          </li>
        </ul>
      )}

      {mode === "leave" && (
        <form action={addLeave} onSubmit={() => setTimeout(onDone, 0)} className="mt-3 flex flex-col gap-3">
      {back && <input type="hidden" name="back" value={back} />}
          <input type="hidden" name="user_id" value={p.id} />
          <input type="hidden" name="day" value={day} />
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[12px] font-bold text-muted">First day</span>
              <input type="date" name="first_day" defaultValue={day} required className="field min-h-12 w-full min-w-0 px-2 text-base" />
            </label>
            <span className="pb-3 text-muted">to</span>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[12px] font-bold text-muted">Last day</span>
              <input type="date" name="last_day" defaultValue={day} required className="field min-h-12 w-full min-w-0 px-2 text-base" />
            </label>
          </div>
          <input name="note" placeholder="Note (optional)" className="field min-h-12 text-base" />
          <button className="btn-primary">Mark {name} on leave</button>
          <button type="button" onClick={() => setMode("menu")} className="btn-ghost">
            Back
          </button>
        </form>
      )}

      {mode === "off" && (
        <form action={takeOff} onSubmit={() => setTimeout(onDone, 0)} className="mt-3 flex flex-col gap-3">
      {back && <input type="hidden" name="back" value={back} />}
          <input type="hidden" name="shift_id" value={o.shift.id} />
          <input type="hidden" name="user_id" value={p.id} />
          <input type="hidden" name="day" value={day} />
          <input type="hidden" name="repeat" value={p.oneDay ? "day" : repeat} />
          {!p.oneDay && <Repeat weekdayName={weekdayName} dayLabel={dayLabel} value={repeat} onChange={setRepeat} />}
          <button className="flex min-h-14 items-center justify-center rounded-xl bg-[#d92d20] text-lg font-semibold text-white">
            Take {name} off
          </button>
          <button type="button" onClick={() => setMode("menu")} className="btn-ghost">
            Back
          </button>
        </form>
      )}
    </>
  );
}

function Row({ icon, title, sub, danger }: { icon: string; title: string; sub?: string; danger?: boolean }) {
  return (
    <span className={`flex items-center gap-3 border-t border-[#f2f4f7] py-3 ${danger ? "text-[#d92d20]" : ""}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f2f4f7] text-[16px]">{icon}</span>
      <span>
        <span className="block text-[15px] font-bold">{title}</span>
        {sub && <span className="block text-[12.5px] font-semibold text-muted">{sub}</span>}
      </span>
    </span>
  );
}
