import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { isOffice } from "@/lib/roles";
import { listEmployees } from "@/lib/data";
import { businessDate, formatDay } from "@/lib/business-date";
import { addDays, decimalHours, hm, periodFor } from "@/lib/pay";
import { formatCents } from "@/lib/money";
import { buildPayRows, getPaySettings, listEntries, listPayMethods, listPayouts, listRates, type PayRow } from "@/lib/people";
import { Avatar } from "@/components/ui/Avatar";
import { Notice } from "@/components/ui/Notice";
import { markPaid, savePaySettings, unmarkPaid } from "../people-actions";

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
  const isOwner = isOffice(me.role);
  const [employees, entries, rates, methods, payouts] = await Promise.all([
    listEmployees(),
    listEntries(period.start, period.end),
    listRates(),
    isOwner ? listPayMethods() : Promise.resolve(new Map<string, "check" | "cash">()),
    isOwner ? listPayouts(period.start) : Promise.resolve(new Map()),
  ]);
  const rows = buildPayRows(employees, entries, rates, period, now);
  // Payday: once a period ends, pay splits into checks and cash, each marked paid as it's handed over.
  const payday = isOwner && !isCurrent && rows.length > 0;
  const groupOf = (r: PayRow) => payouts.get(r.emp.id)?.method ?? methods.get(r.emp.id) ?? null;
  const checks = rows.filter((r) => groupOf(r) === "check");
  const cash = rows.filter((r) => groupOf(r) === "cash");
  const unset = rows.filter((r) => groupOf(r) === null);
  const sum = (list: PayRow[]) => list.reduce((n, r) => n + (r.payCents ?? 0), 0);
  const paidCount = rows.filter((r) => payouts.has(r.emp.id)).length;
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
      {me.role !== "hr" && <Link href="/settings" className="text-sm font-semibold text-muted">← More</Link>}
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

      {payday && (
        <section className="card p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-heading text-[20px] font-extrabold">Payday</h2>
            <span className="text-[13px] font-semibold text-muted">
              {paidCount === rows.length ? "Everyone paid ✓" : `${paidCount} of ${rows.length} paid`}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-canvas px-3 py-2.5">
              <p className="font-heading text-[20px] font-extrabold tabular-nums">{formatCents(sum(checks))}</p>
              <p className="text-[12.5px] font-semibold text-muted">{checks.length} check{checks.length === 1 ? "" : "s"} to write</p>
            </div>
            <div className="rounded-2xl bg-canvas px-3 py-2.5">
              <p className="font-heading text-[20px] font-extrabold tabular-nums">{formatCents(sum(cash))}</p>
              <p className="text-[12.5px] font-semibold text-muted">cash for {cash.length} {cash.length === 1 ? "person" : "people"}</p>
            </div>
          </div>
          {unset.length > 0 && (
            <p className="mt-2 text-[13px] font-medium text-amber">
              {unset.length} without check or cash yet. Tap their name to set it.
            </p>
          )}
        </section>
      )}

      {payday ? (
        <>
          <PayGroup title="Checks" method="check" rows={checks} payouts={payouts} start={period.start} />
          <PayGroup title="Cash" method="cash" rows={cash} payouts={payouts} start={period.start} />
          {unset.length > 0 && <PayGroup title="Check or cash?" method={null} rows={unset} payouts={payouts} start={period.start} />}
        </>
      ) : rows.length === 0 ? (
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
                    {isOwner && methods.get(r.emp.id) ? ` · ${methods.get(r.emp.id) === "check" ? "check" : "cash"}` : ""}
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

type PaidMark = { method: "check" | "cash"; amount_cents: number; check_no: string | null; paid_at: string };

/** One payday list: each person's pay with a Paid button (check number for checks). */
function PayGroup({ title, method, rows, payouts, start }: { title: string; method: "check" | "cash" | null; rows: PayRow[]; payouts: Map<string, PaidMark>; start: string }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h2 className="eyebrow mb-2 px-1">{title}</h2>
      <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
        {rows.map((r) => {
          const paid = payouts.get(r.emp.id);
          const amount = r.payCents ?? 0;
          return (
            <li key={r.emp.id} id={`paid-${r.emp.id}`} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex items-center gap-3">
                <Avatar id={r.emp.id} name={r.emp.full_name} />
                <Link href={`/settings/employees/${r.emp.id}`} className="min-w-0 flex-1">
                  <span className="block font-semibold">{r.emp.full_name}</span>
                  <span className="block text-[13px] text-muted">
                    {decimalHours(r.totals.totalMin)} h{r.totals.otMin > 0 ? ` · ${decimalHours(r.totals.otMin)} OT` : ""}
                    {r.rateCents !== null ? ` · ${formatCents(r.rateCents)}/hr` : ""}
                  </span>
                </Link>
                <span className="text-right font-heading font-bold tabular-nums">
                  {r.payCents !== null ? formatCents(r.payCents) : <span className="text-[13px] font-semibold text-accent">Add rate</span>}
                </span>
              </div>
              {paid ? (
                <form action={unmarkPaid} className="flex items-center justify-between rounded-2xl bg-[#ecfdf3] px-3 py-2">
                  <input type="hidden" name="user_id" value={r.emp.id} />
                  <input type="hidden" name="period_start" value={start} />
                  <span className="text-[13.5px] font-bold text-ok">
                    Paid {paid.method === "check" ? `by check${paid.check_no ? ` #${paid.check_no}` : ""}` : "in cash"} · {formatDay(paid.paid_at)}
                  </span>
                  <button className="text-[13px] font-semibold text-muted">Undo</button>
                </form>
              ) : method && r.payCents !== null ? (
                <form action={markPaid} className="flex items-center gap-2">
                  <input type="hidden" name="user_id" value={r.emp.id} />
                  <input type="hidden" name="period_start" value={start} />
                  <input type="hidden" name="method" value={method} />
                  <input type="hidden" name="amount_cents" value={amount} />
                  {method === "check" && <input name="check_no" inputMode="numeric" placeholder="Check #" className="field min-w-0 flex-1" />}
                  <button className={`btn-primary ${method === "check" ? "" : "flex-1"} min-h-11 px-5 text-[14.5px]`}>
                    {method === "check" ? "Paid" : `Paid ${formatCents(amount)} cash`}
                  </button>
                </form>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
