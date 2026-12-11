import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listEmployees } from "@/lib/data";
import { businessDate, formatDay } from "@/lib/business-date";
import { addDays, decimalHours, hm, periodFor } from "@/lib/pay";
import { formatCents } from "@/lib/money";
import { buildPayRows, getPaySettings, listEntries, listRates } from "@/lib/people";
import { Avatar } from "@/components/ui/Avatar";
import { Notice } from "@/components/ui/Notice";
import { savePaySettings } from "../people-actions";

function nowMs(): number {
  return Date.now();
}

export default async function PayPage({ searchParams }: { searchParams: Promise<{ day?: string; msg?: string; error?: string; rules?: string }> }) {
  const me = await requireProfile("manager");
  const { day, msg, error, rules } = await searchParams;
  const now = new Date(nowMs());
  const today = businessDate(now);
  const settings = await getPaySettings();
  const pick = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today;
  const period = periodFor(pick, settings.anchor, settings.kind);
  const isCurrent = period.start <= today && today < period.end;
  const [employees, entries, rates] = await Promise.all([listEmployees(), listEntries(period.start, period.end), listRates()]);
  const rows = buildPayRows(employees, entries, rates, period, now);
  const isOwner = me.role === "owner";
  const total = rows.reduce(
    (s, r) => ({ min: s.min + r.totals.totalMin, ot: s.ot + r.totals.otMin, pay: s.pay + (r.payCents ?? 0) }),
    { min: 0, ot: 0, pay: 0 },
  );
  const missingRate = rows.filter((r) => r.rateCents === null).length;
  const openCount = rows.reduce((s, r) => s + r.open, 0);
  const label = `${formatDay(period.start)} – ${formatDay(addDays(period.end, -1))}`;
  const csvBase = `/settings/employees/pay/csv?day=${period.start}`;

  return (
    <>
      <Link href="/settings" className="text-sm font-semibold text-muted">← More</Link>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-[28px] leading-tight font-bold">Pay</h1>
        <Link href="/timesheet" className="text-[13px] font-semibold text-muted">Timesheets ›</Link>
      </div>
      <Notice msg={msg} error={error} />

      <nav className="card flex items-center justify-between px-1 py-1">
        <Link href={`/settings/employees/pay?day=${addDays(period.start, -1)}`} className="btn-ghost flex items-center text-ink" aria-label="Previous period">
          <ChevronLeft size={20} aria-hidden />
        </Link>
        <span className="text-center font-semibold">
          {label}
          {isCurrent && <span className="block text-[12px] font-medium text-muted">so far</span>}
        </span>
        {isCurrent ? (
          <span className="w-11" />
        ) : (
          <Link href={`/settings/employees/pay?day=${period.end}`} className="btn-ghost flex items-center text-ink" aria-label="Next period">
            <ChevronRight size={20} aria-hidden />
          </Link>
        )}
      </nav>

      <section className="card p-5">
        <p className="text-[11px] font-semibold tracking-wider text-faint uppercase">{isOwner ? "Total pay" : "Total hours"}</p>
        <p className="font-heading text-[40px] leading-tight font-bold tabular-nums">
          {isOwner ? formatCents(total.pay) : `${decimalHours(total.min)} h`}
        </p>
        <p className="text-[13px] font-medium text-muted">
          {isOwner ? `${decimalHours(total.min)} hours` : ""}
          {total.ot > 0 ? `${isOwner ? " · " : ""}${hm(total.ot)} overtime` : ""}
          {` · ${rows.length} ${rows.length === 1 ? "person" : "people"}`}
        </p>
        {(isOwner && missingRate > 0) || openCount > 0 ? (
          <ul className="mt-3 flex flex-col gap-1 text-[13px] font-medium text-amber">
            {isOwner && missingRate > 0 && <li>{missingRate} without an hourly rate, so their pay isn&apos;t counted. Tap them to add it.</li>}
            {openCount > 0 && <li>{openCount} still clocked in. Their hours count up to now.</li>}
          </ul>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <a href={csvBase} className="btn-primary flex items-center justify-center gap-2 text-[15px]">
            <Download size={17} aria-hidden /> Totals CSV
          </a>
          <a href={`${csvBase}&shifts=1`} className="btn-secondary flex items-center justify-center gap-2 text-[15px]">
            <Download size={17} aria-hidden /> Every shift
          </a>
        </div>
      </section>

      {rows.length === 0 ? (
        <p className="card px-4 py-3.5 text-muted">No hours in this period.</p>
      ) : (
        <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
          {rows.map((r) => (
            <li key={r.emp.id}>
              <Link href={`/settings/employees/${r.emp.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-canvas">
                <Avatar id={r.emp.id} name={r.emp.full_name} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{r.emp.full_name}</span>
                  <span className="block text-[13px] text-muted">
                    {decimalHours(r.totals.regMin)} h
                    {r.totals.otMin > 0 && <span className="font-semibold text-amber"> + {decimalHours(r.totals.otMin)} OT</span>}
                    {isOwner && r.rateCents !== null ? ` · ${formatCents(r.rateCents)}/hr` : ""}
                    {r.edited > 0 ? ` · ${r.edited} edited` : ""}
                  </span>
                </span>
                <span className="text-right font-heading font-bold tabular-nums">
                  {isOwner ? (r.payCents !== null ? formatCents(r.payCents) : <span className="text-[13px] font-semibold text-accent">Add rate</span>) : `${decimalHours(r.totals.totalMin)} h`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {isOwner && (
        <details id="pay-settings" open={!!rules} className="card px-4 py-1">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">Pay period</span>
            <span className="text-[13px] text-muted">{settings.kind === "weekly" ? "Every week" : "Every 2 weeks"}</span>
          </summary>
          <form action={savePaySettings} className="flex flex-col gap-3 pb-4">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">How often you pay</span>
              <select name="kind" defaultValue={settings.kind} className="field bg-white">
                <option value="weekly">Every week</option>
                <option value="biweekly">Every 2 weeks</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">A Monday that starts a pay period</span>
              <input type="date" name="anchor" defaultValue={settings.anchor} className="field" />
            </label>
            <p className="text-[13px] text-muted">Weeks run Monday to Sunday. Overtime is over 40 hours in a week, at 1.5x.</p>
            <button className="btn-secondary">Save</button>
          </form>
        </details>
      )}
    </>
  );
}
