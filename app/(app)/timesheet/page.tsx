import Link from "next/link";
import { ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { hasRoleAtLeast } from "@/lib/roles";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { weekStartIso } from "@/lib/tonight";
import { entryHours, isLongShift } from "@/lib/timesheet";
import { Notice } from "@/components/ui/Notice";
import { addMissedShift, fixMyTime, managerClockOut } from "../time/actions";

type Entry = {
  id: string;
  user_id: string;
  store_id: string;
  clock_in: string;
  clock_out: string | null;
  edited_at: string | null;
  edited_by: string | null;
  orig_clock_in: string | null;
  orig_clock_out: string | null;
  added_by_employee: boolean;
};

const FIX_WINDOW_MS = 7 * 86_400_000;

/** 6.5 -> "6h 30m" */
function hm(h: number): string {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

function nowMs(): number {
  return Date.now();
}
/** "21:05" in New York, for <input type="time">. */
function hhmm(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(iso),
  );
}

export default async function TimesheetPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile();
  const { week, msg, error } = await searchParams;
  const manager = hasRoleAtLeast(me.role, "manager");
  const anchor = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(`${week}T17:00:00Z`) : new Date(nowMs());
  const start = weekStartIso(anchor);
  const end = weekStartIso(new Date(new Date(start).getTime() + 8 * 86_400_000));
  const prevWeek = businessDate(new Date(new Date(start).getTime() - 3 * 86_400_000));
  const nextWeek = businessDate(new Date(new Date(end).getTime() + 12 * 3_600_000));
  const isCurrent = start === weekStartIso(new Date(nowMs()));
  const self = `/timesheet${week ? `?week=${week}` : ""}`;

  const supabase = await createClient();
  let q = supabase
    .from("time_entries")
    .select("id, user_id, store_id, clock_in, clock_out, edited_at, edited_by, orig_clock_in, orig_clock_out, added_by_employee")
    .gte("clock_in", start)
    .lt("clock_in", end)
    .order("clock_in");
  if (!manager) q = q.eq("user_id", me.id);
  const prevStart = weekStartIso(new Date(new Date(start).getTime() - 3 * 86_400_000));
  const [stores, employees, entriesRes, prevRes] = await Promise.all([
    listStores(),
    listEmployees(),
    q,
    manager
      ? Promise.resolve({ data: [] as Entry[] })
      : supabase.from("time_entries").select("clock_in, clock_out").eq("user_id", me.id).gte("clock_in", prevStart).lt("clock_in", start),
  ]);
  const entries = (entriesRes.data ?? []) as Entry[];
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const empName = new Map(employees.map((e) => [e.id, e.full_name]));
  const now = new Date(nowMs());
  const today = businessDate(now);

  const byUser = new Map<string, Entry[]>();
  for (const e of entries) byUser.set(e.user_id, [...(byUser.get(e.user_id) ?? []), e]);
  if (!byUser.has(me.id) && !manager) byUser.set(me.id, []);
  const prevTotal = ((prevRes.data ?? []) as Pick<Entry, "clock_in" | "clock_out">[]).reduce((sum, e) => sum + entryHours(e, now), 0);
  const startDay = new Date(`${businessDate(start)}T12:00:00Z`).getTime();
  const dayIdx = (iso: string) => Math.round((new Date(`${businessDate(iso)}T12:00:00Z`).getTime() - startDay) / 86_400_000);
  const perDay = [0, 0, 0, 0, 0, 0, 0];
  if (!manager) for (const e of byUser.get(me.id) ?? []) {
    const i = dayIdx(e.clock_in);
    if (i >= 0 && i < 7) perDay[i] += entryHours(e, now);
  }
  const maxDay = Math.max(8, ...perDay);
  const todayIdx = isCurrent ? dayIdx(now.toISOString()) : -1;
  const people = [...byUser.keys()].sort((a, b) =>
    a === me.id ? -1 : b === me.id ? 1 : (empName.get(a) ?? "").localeCompare(empName.get(b) ?? ""),
  );

  function EditedNote({ e }: { e: Entry }) {
    if (!e.edited_at) return null;
    const by = e.edited_by === e.user_id ? "them" : empName.get(e.edited_by ?? "")?.split(" ")[0] ?? "a manager";
    const mineEdit = e.edited_by === me.id;
    return (
      <details className="mt-1 text-sm">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-full bg-[#f1f0ec] px-2 py-0.5 text-xs font-semibold text-muted [&::-webkit-details-marker]:hidden">
          <Pencil size={11} aria-hidden /> {e.added_by_employee ? "Added" : "Edited"}
        </summary>
        <p className="mt-1 text-muted">
          {e.added_by_employee
            ? `Added ${mineEdit ? "by you" : `by ${by}`} after the shift.`
            : `Was ${e.orig_clock_in ? formatTime(e.orig_clock_in) : "?"} – ${e.orig_clock_out ? formatTime(e.orig_clock_out) : "no clock-out"}. Changed ${mineEdit ? "by you" : `by ${by}`} ${formatDay(e.edited_at)}.`}
        </p>
      </details>
    );
  }

  function EntryRow({ e, mine }: { e: Entry; mine: boolean }) {
    const hours = entryHours(e, now);
    const long = isLongShift(e, now);
    const canFix = mine && now.getTime() - new Date(e.clock_in).getTime() < FIX_WINDOW_MS;
    const canClockOut = manager && !mine && !e.clock_out;
    return (
      <li className="py-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">
            {formatDay(e.clock_in)} · {storeName.get(e.store_id) ?? "Store"}
          </span>
          <span className="font-heading font-bold tabular-nums">{manager ? `${hours.toFixed(1)} h` : e.clock_out ? hm(hours) : <span className="pill bg-[#ecfdf3] text-ok">On shift</span>}</span>
        </div>
        <p className={`text-sm ${long ? "font-medium text-amber" : "text-muted"}`}>
          {formatTime(e.clock_in)} – {e.clock_out ? formatTime(e.clock_out) : "now"}
          {long && " · over 12 h"}
        </p>
        <EditedNote e={e} />
        {canFix && (
          <details className="group mt-1">
            <summary className="btn-ghost -mx-3 inline-flex cursor-pointer list-none items-center gap-1 text-sm [&::-webkit-details-marker]:hidden">
              <Pencil size={14} aria-hidden /> {e.clock_out ? "Fix time" : "Fix start time or clock out"}
            </summary>
            <form action={fixMyTime} className="mt-2 flex flex-col gap-3">
              <input type="hidden" name="entry_id" value={e.id} />
              <input type="hidden" name="back" value={self} />
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Started
                  <input type="date" name="in_date" required defaultValue={businessDate(e.clock_in)} max={today} className="field min-h-12 text-base" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  &nbsp;
                  <input type="time" name="in_time" required defaultValue={hhmm(e.clock_in)} className="field min-h-12 text-base" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Finished
                  <input
                    type="date"
                    name="out_date"
                    defaultValue={businessDate(e.clock_out ?? now.toISOString())}
                    max={today}
                    className="field min-h-12 text-base"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  &nbsp;
                  <input type="time" name="out_time" defaultValue={e.clock_out ? hhmm(e.clock_out) : ""} className="field min-h-12 text-base" />
                </label>
              </div>
              {!e.clock_out && (
                <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                  <input type="checkbox" name="still_here" value="1" className="size-5 accent-ink" />
                  I&apos;m still working (just fix the start)
                </label>
              )}
              <button className="btn-primary min-h-12 text-base">Save</button>
            </form>
          </details>
        )}
        {canClockOut && (
          <details className="group mt-1">
            <summary className="btn-ghost -mx-3 inline-flex cursor-pointer list-none items-center text-sm [&::-webkit-details-marker]:hidden">
              Clock out for them
            </summary>
            <form action={managerClockOut} className="mt-2 flex flex-col gap-3">
              <input type="hidden" name="entry_id" value={e.id} />
              <input type="hidden" name="back" value={self} />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" name="date" required defaultValue={today} className="field min-h-12 text-base" aria-label="Date" />
                <input type="time" name="time" required defaultValue={hhmm(now.toISOString())} className="field min-h-12 text-base" aria-label="Time" />
              </div>
              <button className="btn-primary min-h-12 text-base">Clock out</button>
            </form>
          </details>
        )}
      </li>
    );
  }

  const AddMissed = (
    <details className="card group px-4 py-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold text-accent [&::-webkit-details-marker]:hidden">
        <Plus size={18} aria-hidden /> Add a shift I forgot
      </summary>
      <form action={addMissedShift} className="flex flex-col gap-3 pb-4">
        <input type="hidden" name="back" value={self} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Store
          <select name="store_id" required defaultValue={me.home_store_id ?? stores[0]?.id} className="field min-h-12 text-base">
            {stores
              .filter((s) => s.active)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Day
          <input type="date" name="date" required defaultValue={today} max={today} className="field min-h-12 text-base" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Started
            <input type="time" name="in_time" required className="field min-h-12 text-base" />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Finished
            <input type="time" name="out_time" required className="field min-h-12 text-base" />
          </label>
        </div>
        <button className="btn-primary min-h-12 text-base">Add shift</button>
      </form>
    </details>
  );

  return (
    <>
      <h1 className="font-heading text-[30px] leading-tight font-bold">{manager ? "Timesheets" : "My hours"}</h1>
      <Notice msg={msg} error={error} />

      <nav className="card flex items-center justify-between px-1 py-1">
        <Link href={`/timesheet?week=${prevWeek}`} className="btn-ghost flex items-center text-ink" aria-label="Previous week">
          <ChevronLeft size={20} aria-hidden />
        </Link>
        <span className="font-semibold">Week of {formatDay(businessDate(start))}</span>
        {isCurrent ? (
          <span className="w-11" />
        ) : (
          <Link href={`/timesheet?week=${nextWeek}`} className="btn-ghost flex items-center text-ink" aria-label="Next week">
            <ChevronRight size={20} aria-hidden />
          </Link>
        )}
      </nav>


      {people.length === 0 && <p className="text-muted">No shifts this week.</p>}
      {people.map((uid) => {
        const list = byUser.get(uid)!;
        const total = list.reduce((sum, e) => sum + entryHours(e, now), 0);
        const longCount = list.filter((e) => isLongShift(e, now)).length;
        const mine = uid === me.id;
        const body = (
          <ul className="divide-y divide-[#f1f0ec]">
            {list.map((e) => (
              <EntryRow key={e.id} e={e} mine={mine} />
            ))}
            {list.length === 0 && <li className="py-3 text-muted">No shifts this week.</li>}
          </ul>
        );
        return manager ? (
          <details key={uid} open={mine && people.length === 1} className="card px-4 py-1">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="font-semibold">
                {mine ? "You" : (empName.get(uid) ?? "Employee")}
                {longCount > 0 && <span className="ml-2 text-sm text-amber">{longCount} over 12 h</span>}
              </span>
              <span className="font-heading font-bold tabular-nums">{total.toFixed(1)} h</span>
            </summary>
            {body}
          </details>
        ) : (
          <div key={uid} className="flex flex-col gap-4">
            <section className="card p-5">
              <p className="text-[11px] font-semibold tracking-wider text-faint uppercase">{isCurrent ? "This week" : "That week"}</p>
              <p className="font-heading text-[44px] leading-tight font-bold tabular-nums">{hm(total)}</p>
              <p className="text-[13px] font-medium text-muted">
                {list.length} shift{list.length === 1 ? "" : "s"}
                {isCurrent && prevTotal > 0 ? ` · last week ${hm(prevTotal)}` : ""}
              </p>
              <div className="mt-4 flex h-14 items-end gap-1.5" aria-hidden>
                {perDay.map((h, i) => (
                  <span
                    key={i}
                    className={`flex-1 rounded-md ${h > 0 ? (i === todayIdx ? "bg-[#c7d7fe]" : "bg-ink") : "bg-[#f1f0ec]"}`}
                    style={{ height: `${h > 0 ? Math.max(14, (h / maxDay) * 100) : 8}%` }}
                  />
                ))}
              </div>
              <div className="mt-1.5 flex gap-1.5 text-center text-[11px] font-semibold text-faint" aria-hidden>
                {DAYS.map((d, i) => (
                  <span key={i} className={`flex-1 ${i === todayIdx ? "text-accent" : ""}`}>
                    {d}
                  </span>
                ))}
              </div>
            </section>
            <p className="-mb-1 px-1 text-sm font-medium text-muted">Tap Fix time on any shift. No need to ask anyone.</p>
            <section className="card px-4 py-1">
              <ul className="divide-y divide-[#f1f0ec]">
                {[...list].reverse().map((e) => (
                  <EntryRow key={e.id} e={e} mine={mine} />
                ))}
                {list.length === 0 && <li className="py-3 text-muted">No shifts this week.</li>}
              </ul>
            </section>
          </div>
        );
      })}

      {AddMissed}
    </>
  );
}
