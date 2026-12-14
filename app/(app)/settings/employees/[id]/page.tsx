import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageSquare, Pencil, Phone } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canManageEmployee, getEmployee, listAccess, listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL, isOffice } from "@/lib/roles";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { addDays, decimalHours, entryMinutes, hm, payCents, periodFor, shiftLabel, shiftMinutes, splitOvertime } from "@/lib/pay";
import { dayRoster, onLeave } from "@/lib/schedule";
import { loadSchedule } from "@/lib/schedule-data";
import { removeLeave } from "../shifts/actions";
import { formatCents } from "@/lib/money";
import { currentPeriod, displayPhone, listEntries, listRates } from "@/lib/people";
import { Avatar } from "@/components/ui/Avatar";
import { storeColors } from "@/lib/store-colors";
import { Notice, type SP } from "@/components/ui/Notice";

function nowMs(): number {
  return Date.now();
}

type CloseRow = { id: string; store_id: string; business_date: string; balanced: boolean | null };

export default async function PersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const { msg, error } = await searchParams;
  const emp = await getEmployee(id);
  if (!emp) notFound();

  const now = new Date(nowMs());
  const today = businessDate(now);
  const { period, settings } = await currentPeriod(today);
  const prev = periodFor(addDays(period.start, -1), settings.anchor, settings.kind);
  const supabase = await createClient();
  const [managed, stores, access, entries, rates, sched, closesRes] = await Promise.all([
    listManagedStoreIds(me.id, me.role),
    listStores(),
    listAccess(id),
    listEntries(prev.start, addDays(today, 1), id),
    listRates(),
    loadSchedule(today, addDays(today, 60)),
    supabase
      .from("closes")
      .select("id, store_id, business_date, balanced")
      .eq("submitted_by", id)
      .eq("status", "submitted")
      .order("submitted_at", { ascending: false })
      .limit(5),
  ]);
  const closes = (closesRes.data ?? []) as CloseRow[];
  const flagsRes = closes.length
    ? await supabase.from("flags").select("close_id, bin_no").in("close_id", closes.map((c) => c.id)).neq("status", "superseded").not("bin_no", "is", null)
    : { data: [] };
  const binFlags = new Map<string, number>();
  for (const f of (flagsRes.data ?? []) as { close_id: string }[]) binFlags.set(f.close_id, (binFlags.get(f.close_id) ?? 0) + 1);

  const canEdit = canManageEmployee(me, emp, managed);
  const isOwner = isOffice(me.role);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const otherStores = access.filter((a) => a.kind === "allowed").map((a) => storeName.get(a.store_id)).filter(Boolean);
  const phone = displayPhone(emp);
  const rate = rates.get(id) ?? null;
  const thisT = splitOvertime(entries, period, now);
  const prevT = splitOvertime(entries, prev, now);
  const openEntry = entries.find((e) => !e.clock_out);
  const recent = [...entries].reverse().slice(0, 8);
  const next7 = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => ({
    day: d,
    leave: onLeave(sched.leaves, id, d),
    shifts: dayRoster(d, sched).filter((r) => r.people.some((p) => p.user_id === id)).map((r) => r.shift),
  }));
  const leaves = sched.leaves.filter((l) => l.user_id === id).sort((a, b) => a.first_day.localeCompare(b.first_day));
  const colors = storeColors(stores);
  const plannedMin = next7.reduce((sum, d) => sum + (d.leave ? 0 : d.shifts.reduce((m, x) => m + shiftMinutes(x), 0)), 0);

  return (
    <>
      <div className="flex items-center justify-between">
        <Link href={me.role === "hr" ? "/team" : "/settings/employees"} className="text-sm font-semibold text-muted">← {me.role === "hr" ? "Team" : "People"}</Link>
        {canEdit && (
          <Link href={`/settings/employees/${id}/edit`} className="flex items-center gap-1.5 text-sm font-semibold text-accent">
            <Pencil size={15} aria-hidden /> Edit
          </Link>
        )}
      </div>

      <section className="flex items-center gap-4">
        <Avatar id={emp.id} name={emp.full_name} size="size-16 text-xl" />
        <div className="min-w-0">
          <h1 className="font-heading text-[26px] leading-tight font-bold">{emp.full_name}</h1>
          <p className="text-[14px] text-muted">
            {emp.active ? ROLE_LABEL[emp.role] : "Deactivated"}
            {emp.home_store_id && storeName.has(emp.home_store_id) ? ` · ${storeName.get(emp.home_store_id)}` : ""}
            {otherStores.length ? ` (+ ${otherStores.join(", ")})` : ""}
          </p>
          {openEntry && (
            <p className="mt-1 text-[13px] font-semibold text-ok">
              On shift at {storeName.get(openEntry.store_id) ?? "store"} since {formatTime(openEntry.clock_in)}
            </p>
          )}
        </div>
      </section>
      <Notice msg={msg} error={error} />

      {phone ? (
        <div className="grid grid-cols-2 gap-3">
          <a href={`tel:${phone.e164}`} className="btn-secondary flex items-center justify-center gap-2">
            <Phone size={17} aria-hidden /> Call
          </a>
          <a href={`sms:${phone.e164}`} className="btn-secondary flex items-center justify-center gap-2">
            <MessageSquare size={17} aria-hidden /> Text
          </a>
          <p className="col-span-2 -mt-1 text-center text-[13px] text-muted">{phone.pretty}</p>
        </div>
      ) : (
        canEdit && (
          <Link href={`/settings/employees/${id}/edit`} className="card px-4 py-3 text-[14px] font-semibold text-accent">
            + Add their phone number
          </Link>
        )
      )}

      <section className="card p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="section-title">This pay period</h2>
          <span className="text-[12px] text-muted">
            {formatDay(period.start)} – {formatDay(addDays(period.end, -1))}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-2">
          <span>
            <span className="font-heading text-[32px] font-bold tabular-nums">{decimalHours(thisT.totalMin)}</span>
            <span className="ml-1 text-[13px] text-muted">hours</span>
          </span>
          {isOwner && rate !== null && (
            <span>
              <span className="font-heading text-[32px] font-bold tabular-nums">{formatCents(payCents(thisT, rate))}</span>
              <span className="ml-1 text-[13px] text-muted">pay so far</span>
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] text-muted">
          {thisT.otMin > 0 && <span className="font-semibold text-amber">{hm(thisT.otMin)} overtime · </span>}
          Last period {decimalHours(prevT.totalMin)} h
          {isOwner && rate !== null ? ` · ${formatCents(payCents(prevT, rate))}` : ""}
          {isOwner && (rate !== null ? ` · ${formatCents(rate)}/hr` : "")}
        </p>
        {isOwner && rate === null && canEdit && (
          <Link href={`/settings/employees/${id}/edit`} className="mt-2 inline-block text-[14px] font-semibold text-accent">
            Set hourly rate to see pay
          </Link>
        )}
      </section>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">Next 7 days</h2>
          <Link href="/settings/employees/shifts" className="text-[13px] font-semibold text-accent">
            Schedule
          </Link>
        </div>
        <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
          {next7.map((d) => (
            <li key={d.day} className="flex min-h-11 items-center gap-3 px-4 py-1.5">
              <span className="w-20 shrink-0 text-[14px] font-semibold">{formatDay(d.day).replace(/ \w+ /, " ")}</span>
              {d.leave ? (
                <span className="flex-1 text-[14px] font-semibold text-[#b54708]">On leave</span>
              ) : d.shifts.length ? (
                <span className="flex flex-1 flex-wrap justify-end gap-1.5">
                  {d.shifts.map((x) => (
                    <span key={x.id} className="rounded-lg px-2 py-0.5 text-[13px] font-semibold" style={{ background: colors.get(x.store_id)?.bg, color: colors.get(x.store_id)?.fg }}>
                      {storeName.get(x.store_id) ?? "Store"} {x.name.toLowerCase()} · {shiftLabel(x)}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="flex-1 text-right text-[14px] text-faint">Off</span>
              )}
            </li>
          ))}
        </ul>
        {plannedMin > 0 && <p className="mt-1.5 px-1 text-[13px] text-muted">{decimalHours(plannedMin).replace(/\.00$/, "")} hours scheduled</p>}
        {leaves.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {leaves.map((l) => (
              <li key={l.id} className="card flex items-center gap-3 px-4 py-2">
                <span className="flex-1 text-[14px]">
                  🌴 Leave {formatDay(l.first_day)}
                  {l.last_day !== l.first_day ? ` – ${formatDay(l.last_day)}` : ""}
                  {l.note ? <span className="text-muted"> · {l.note}</span> : null}
                </span>
                {canEdit && (
                  <form action={removeLeave}>
                    <input type="hidden" name="leave_id" value={l.id} />
                    <input type="hidden" name="back" value={`/settings/employees/${id}`} />
                    <button className="text-[13px] font-semibold text-warn">Remove</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="section-title mb-2.5">Recent shifts</h2>
        {recent.length ? (
          <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
            {recent.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {formatDay(e.clock_in)} · {formatTime(e.clock_in)} – {e.clock_out ? formatTime(e.clock_out) : "now"}
                  </span>
                  <span className="block text-[13px] text-muted">
                    {storeName.get(e.store_id) ?? "Store"}
                    {e.edited_at && (
                      <span className="text-amber">
                        {" "}
                        · edited{e.orig_clock_in ? `, was ${formatTime(e.orig_clock_in)}` : ""}
                        {e.orig_clock_out ? ` – ${formatTime(e.orig_clock_out)}` : ""}
                      </span>
                    )}
                    {e.added_by_employee && !e.edited_at && <span className="text-amber"> · added by them</span>}
                  </span>
                </span>
                <span className="font-heading font-bold tabular-nums">{decimalHours(entryMinutes(e, now))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card px-4 py-3.5 text-muted">No shifts in the last two pay periods.</p>
        )}
        <Link href="/timesheet" className="mt-1.5 inline-block px-1 text-[13px] font-semibold text-muted">
          All timesheets →
        </Link>
      </section>

      <section>
        <h2 className="section-title mb-2.5">Closes they submitted</h2>
        {closes.length ? (
          <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
            {closes.map((c) => {
              const n = binFlags.get(c.id) ?? 0;
              const clean = c.balanced !== false && n === 0;
              return (
                <li key={c.id}>
                  <Link href={`/close/${c.id}/review`} className="flex min-h-12 items-center gap-3 px-4 active:bg-canvas">
                    <span className="flex-1">
                      <span className="font-semibold">{formatDay(c.business_date)}</span>
                      <span className="text-[13px] text-muted"> · {storeName.get(c.store_id) ?? "Store"}</span>
                    </span>
                    {clean ? (
                      <span className="pill bg-[#ecfdf3] text-ok">Clean</span>
                    ) : (
                      <span className="pill bg-[#fffaeb] text-amber">{n ? `${n} bin${n === 1 ? "" : "s"} to check` : "Off balance"}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card px-4 py-3.5 text-muted">No closes yet.</p>
        )}
      </section>
    </>
  );
}
