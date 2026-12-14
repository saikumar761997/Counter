import Link from "next/link";
import { CalendarDays, ChevronRight, Wallet } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { ROLE_LABEL, isOffice } from "@/lib/roles";
import { shortName, duration } from "@/lib/now";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { addDays, decimalHours, shiftLabel } from "@/lib/pay";
import { dayGaps, dayRoster } from "@/lib/schedule";
import { loadSchedule } from "@/lib/schedule-data";
import { formatCents } from "@/lib/money";
import { buildPayRows, currentPeriod, listEntries, listRates } from "@/lib/people";
import { Avatar } from "@/components/ui/Avatar";
import { Notice, type SP } from "@/components/ui/Notice";

function nowMs(): number {
  return Date.now();
}

export default async function PeoplePage({ searchParams }: { searchParams: SP }) {
  const me = await requireProfile("manager");
  const { msg, error } = await searchParams;
  const now = new Date(nowMs());
  const today = businessDate(now);
  const { period } = await currentPeriod(today);
  const [employees, stores, entries, rates, sched] = await Promise.all([
    listEmployees(),
    listStores(),
    listEntries(addDays(period.start, -1), addDays(today, 1)),
    listRates(),
    loadSchedule(today, addDays(today, 6)),
  ]);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const personName = new Map(employees.map((e) => [e.id, e.full_name]));
  const inPeriod = entries.filter((e) => businessDate(e.clock_in) >= period.start);
  const rows = buildPayRows(employees, inPeriod, rates, period, now);
  const rowBy = new Map(rows.map((r) => [r.emp.id, r]));
  const totalMin = rows.reduce((s, r) => s + r.totals.totalMin, 0);
  const totalPay = rows.reduce((s, r) => s + (r.payCents ?? 0), 0);
  const isOwner = isOffice(me.role);

  const open = entries.filter((e) => !e.clock_out).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
  const todayShift = new Map<string, { starts_at: string; ends_at: string }>();
  for (const r of dayRoster(today, sched)) for (const p of r.people) if (!p.onLeave) todayShift.set(p.user_id, r.shift);
  const gapDays = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => dayGaps(d, sched));
  const weekGaps = gapDays.reduce((a, b) => a + b, 0);
  const active = employees.filter((e) => e.active);
  const inactive = employees.filter((e) => !e.active);
  const periodLabel = `${formatDay(period.start)} – ${formatDay(addDays(period.end, -1))}`;

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-[28px] leading-tight font-bold">People</h1>
        <Link href="/settings/employees/new" className="btn-secondary min-h-10 px-4 text-sm">+ Add</Link>
      </div>
      <Notice msg={msg} error={error} />

      <div className="grid grid-cols-2 gap-3">
        <Link href="/settings/employees/pay" className="card flex flex-col gap-1 p-4 active:bg-canvas">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
            <Wallet size={15} aria-hidden /> Pay
          </span>
          <span className="font-heading text-[26px] leading-tight font-bold tabular-nums">
            {isOwner && totalPay > 0 ? formatCents(totalPay).replace(/\.\d\d$/, "") : `${decimalHours(totalMin).replace(/\.00$/, "")} h`}
          </span>
          <span className="text-[12px] text-muted">{periodLabel}</span>
        </Link>
        <Link href="/settings/employees/shifts" className="card flex flex-col gap-1 p-4 active:bg-canvas">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
            <CalendarDays size={15} aria-hidden /> Schedule
          </span>
          {weekGaps > 0 ? (
            <>
              <span className="font-heading text-[26px] leading-tight font-bold text-[#d92d20] tabular-nums">{weekGaps}</span>
              <span className="text-[12px] text-muted">{weekGaps === 1 ? "shift needs" : "shifts need"} someone · 7 days</span>
            </>
          ) : (
            <>
              <span className="font-heading text-[26px] leading-tight font-bold text-ok">✓</span>
              <span className="text-[12px] text-muted">{sched.shifts.length ? "all covered · 7 days" : "set up shifts"}</span>
            </>
          )}
        </Link>
      </div>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">On shift now</h2>
          <Link href="/timesheet" className="text-[13px] font-semibold text-muted">Timesheets</Link>
        </div>
        {open.length ? (
          <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
            {open.map((e) => {
              const ms = now.getTime() - new Date(e.clock_in).getTime();
              return (
                <li key={e.id}>
                  <Link href={`/settings/employees/${e.user_id}`} className="flex items-center gap-3 px-4 py-3 active:bg-canvas">
                    <Avatar id={e.user_id} name={personName.get(e.user_id) ?? ""} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{shortName(personName.get(e.user_id))}</span>
                      <span className="block text-[13px] text-muted">
                        {storeName.get(e.store_id) ?? "Store"} · since {formatTime(e.clock_in)}
                      </span>
                    </span>
                    <span className={`text-sm font-semibold tabular-nums ${ms > 12 * 3_600_000 ? "text-amber" : "text-[#3d4148]"}`}>{duration(ms)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card px-4 py-3.5 text-muted">No one is clocked in right now.</p>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">Everyone</h2>
          <span className="text-[13px] text-muted">hours this period</span>
        </div>
        <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
          {active.map((e) => {
            const r = rowBy.get(e.id);
            const shift = todayShift.get(e.id);
            return (
              <li key={e.id}>
                <Link href={`/settings/employees/${e.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 active:bg-canvas">
                  <Avatar id={e.id} name={e.full_name} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{e.full_name}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {ROLE_LABEL[e.role]}
                      {e.home_store_id && storeName.has(e.home_store_id) ? ` · ${storeName.get(e.home_store_id)}` : ""}
                      {shift ? ` · today ${shiftLabel(shift)}` : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className={`block font-heading font-bold tabular-nums ${r && r.totals.otMin > 0 ? "text-amber" : ""}`}>
                      {r ? `${decimalHours(r.totals.totalMin)} h` : "—"}
                    </span>
                    {r && r.totals.otMin > 0 && <span className="block text-[11px] font-semibold text-amber">overtime</span>}
                  </span>
                  <ChevronRight size={18} className="text-faint" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {inactive.length > 0 && (
        <details className="card px-4 py-1">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-muted [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">Deactivated ({inactive.length})</span>
            <ChevronRight size={18} aria-hidden />
          </summary>
          <ul className="divide-y divide-[#f1f0ec]">
            {inactive.map((e) => (
              <li key={e.id}>
                <Link href={`/settings/employees/${e.id}`} className="flex min-h-12 items-center gap-3 opacity-60">
                  <Avatar id={e.id} name={e.full_name} size="size-8 text-[12px]" />
                  <span className="font-semibold">{e.full_name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
