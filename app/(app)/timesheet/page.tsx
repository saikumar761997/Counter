import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { hasRoleAtLeast } from "@/lib/roles";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { weekStartIso } from "@/lib/tonight";
import { entryHours, isLongShift } from "@/lib/timesheet";
import { Notice } from "@/components/ui/Notice";
import { decidePunchFix, requestPunchFix } from "../time/actions";

type Entry = { id: string; user_id: string; store_id: string; clock_in: string; clock_out: string | null; note: string | null };
type Fix = {
  id: string;
  time_entry_id: string;
  user_id: string;
  store_id: string;
  field: "clock_in" | "clock_out";
  requested_time: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
};

function nowMs(): number {
  return Date.now();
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
    .select("id, user_id, store_id, clock_in, clock_out, note")
    .gte("clock_in", start)
    .lt("clock_in", end)
    .order("clock_in");
  if (!manager) q = q.eq("user_id", me.id);
  const [stores, employees, entriesRes, fixesRes] = await Promise.all([
    listStores(),
    listEmployees(),
    q,
    supabase
      .from("punch_fixes")
      .select("id, time_entry_id, user_id, store_id, field, requested_time, reason, status")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const entries = (entriesRes.data ?? []) as Entry[];
  const fixes = (fixesRes.data ?? []) as Fix[];
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const empName = new Map(employees.map((e) => [e.id, e.full_name]));
  const now = new Date(nowMs());
  const pendingForMe = fixes.filter((f) => f.status === "pending" && f.user_id !== me.id && manager);
  const fixesByEntry = new Map<string, Fix[]>();
  for (const f of fixes) fixesByEntry.set(f.time_entry_id, [...(fixesByEntry.get(f.time_entry_id) ?? []), f]);

  const byUser = new Map<string, Entry[]>();
  for (const e of entries) byUser.set(e.user_id, [...(byUser.get(e.user_id) ?? []), e]);
  const people = [...byUser.keys()].sort((a, b) =>
    a === me.id ? -1 : b === me.id ? 1 : (empName.get(a) ?? "").localeCompare(empName.get(b) ?? ""),
  );
  const fieldLabel = { clock_in: "Clock in", clock_out: "Clock out" } as const;

  function EntryRow({ e, mine }: { e: Entry; mine: boolean }) {
    const hours = entryHours(e, now);
    const long = isLongShift(e, now);
    const entryFixes = fixesByEntry.get(e.id) ?? [];
    const pending = entryFixes.some((f) => f.status === "pending");
    return (
      <li className={`rounded-xl border-2 px-4 py-3 ${long ? "border-warn" : "border-line"}`}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">
            {formatDay(e.clock_in)} · {storeName.get(e.store_id) ?? "Store"}
          </span>
          <span className="font-heading font-bold tabular-nums">{hours.toFixed(1)} h</span>
        </div>
        <p className="text-sm text-muted">
          {formatTime(e.clock_in)} – {e.clock_out ? formatTime(e.clock_out) : "still clocked in"}
        </p>
        {long && <p className="text-sm font-medium text-warn">Over 14 hours. Missed punch?</p>}
        {entryFixes.map((f) => (
          <p key={f.id} className="text-sm text-muted">
            Fix {f.status}: {fieldLabel[f.field]} → {formatDay(f.requested_time)} {formatTime(f.requested_time)}
          </p>
        ))}
        {mine && !pending && (
          <details className="mt-2">
            <summary className="btn-ghost -mx-3 inline-flex cursor-pointer items-center">Fix my time</summary>
            <form action={requestPunchFix} className="mt-2 flex flex-col gap-2">
              <input type="hidden" name="entry_id" value={e.id} />
              <input type="hidden" name="back" value={self} />
              <label className="flex flex-col gap-1 text-sm font-medium">
                Which punch?
                <select name="field" defaultValue={e.clock_out && !long ? "clock_in" : "clock_out"} className="field text-base">
                  <option value="clock_in">Clock in</option>
                  <option value="clock_out">Clock out</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Date
                  <input type="date" name="date" required defaultValue={businessDate(e.clock_in)} className="field text-base" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Actual time
                  <input type="time" name="time" required className="field text-base" />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Reason
                <input name="reason" required maxLength={200} placeholder="Forgot to clock out" className="field text-base" />
              </label>
              <button className="btn-secondary">Send to manager</button>
            </form>
          </details>
        )}
      </li>
    );
  }

  return (
    <>
      <Link href="/" className="btn-ghost -ml-3 self-start">← Home</Link>
      <h1 className="font-heading text-2xl font-bold">{manager ? "Timesheets" : "My hours"}</h1>
      <Notice msg={msg} error={error} />

      <nav className="flex items-center justify-between">
        <Link href={`/timesheet?week=${prevWeek}`} className="btn-ghost">← Prev</Link>
        <span className="font-semibold">Week of {formatDay(businessDate(start))}</span>
        {isCurrent ? <span className="w-16" /> : <Link href={`/timesheet?week=${nextWeek}`} className="btn-ghost">Next →</Link>}
      </nav>

      {pendingForMe.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-bold">Time fixes to approve</h2>
          {pendingForMe.map((f) => (
            <div key={f.id} className="rounded-xl border-2 border-accent px-4 py-3">
              <p className="font-semibold">
                {empName.get(f.user_id) ?? "Employee"} · {storeName.get(f.store_id) ?? "Store"}
              </p>
              <p>
                {fieldLabel[f.field]} → {formatDay(f.requested_time)} {formatTime(f.requested_time)}
              </p>
              <p className="text-sm text-muted">“{f.reason}”</p>
              <form action={decidePunchFix} className="mt-2 grid grid-cols-2 gap-2">
                <input type="hidden" name="fix_id" value={f.id} />
                <input type="hidden" name="back" value={self} />
                <button name="decision" value="approve" className="btn-primary">Approve</button>
                <button name="decision" value="reject" className="btn-secondary">Reject</button>
              </form>
            </div>
          ))}
        </section>
      )}

      {people.length === 0 && <p className="text-muted">No shifts this week.</p>}
      {people.map((uid) => {
        const list = byUser.get(uid)!;
        const total = list.reduce((sum, e) => sum + entryHours(e, now), 0);
        const longCount = list.filter((e) => isLongShift(e, now)).length;
        const mine = uid === me.id;
        const body = (
          <ul className="mt-2 flex flex-col gap-2">
            {list.map((e) => (
              <EntryRow key={e.id} e={e} mine={mine} />
            ))}
          </ul>
        );
        return manager ? (
          <details key={uid} open={mine && people.length === 1} className="rounded-xl border-2 border-line px-4 py-3">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2">
              <span className="font-semibold">
                {mine ? "You" : (empName.get(uid) ?? "Employee")}
                {longCount > 0 && <span className="ml-2 text-sm text-warn">{longCount} over 14 h</span>}
              </span>
              <span className="font-heading font-bold tabular-nums">{total.toFixed(1)} h</span>
            </summary>
            {body}
          </details>
        ) : (
          <section key={uid}>
            <p className="flex justify-between font-semibold">
              <span>Total this week</span>
              <span className="font-heading tabular-nums">{total.toFixed(1)} h</span>
            </p>
            {body}
          </section>
        );
      })}
    </>
  );
}
