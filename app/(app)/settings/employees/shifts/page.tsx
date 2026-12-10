import Link from "next/link";
import { X } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listManagedStoreIds, listStores } from "@/lib/data";
import { businessDate } from "@/lib/business-date";
import { shiftLabel, weekdayOf, WEEKDAYS } from "@/lib/pay";
import { listShiftPlan } from "@/lib/people";
import { Avatar } from "@/components/ui/Avatar";
import { Notice } from "@/components/ui/Notice";
import { addShift, removeShift } from "../people-actions";

function nowMs(): number {
  return Date.now();
}

export default async function ShiftsBoardPage({ searchParams }: { searchParams: Promise<{ d?: string; msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { d, msg, error } = await searchParams;
  const todayIdx = weekdayOf(businessDate(new Date(nowMs())));
  const day = d !== undefined && /^[0-6]$/.test(d) ? Number(d) : todayIdx;
  const [employees, stores, plan, managed] = await Promise.all([listEmployees(), listStores(), listShiftPlan(), listManagedStoreIds(me.id, me.role)]);
  const active = employees.filter((e) => e.active && e.id !== me.id && (me.role === "owner" || (e.role !== "manager" && e.role !== "owner")));
  const name = new Map(employees.map((e) => [e.id, e.full_name]));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const dayPlan = plan.filter((p) => p.weekday === day);
  const onToday = new Map(dayPlan.map((p) => [p.user_id, p]));
  const shown = stores.filter((s) => s.active && managed.has(s.id));
  const self = `/settings/employees/shifts?d=${day}`;

  return (
    <>
      <Link href="/settings/employees" className="text-sm font-semibold text-muted">← People</Link>
      <div>
        <h1 className="font-heading text-[28px] leading-tight font-bold">Shifts</h1>
        <p className="text-muted">Who usually works where, each day of the week.</p>
      </div>
      <Notice msg={msg} error={error} />

      <nav className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((w, i) => (
          <Link
            key={w}
            href={`/settings/employees/shifts?d=${i}`}
            className={`flex min-h-11 flex-col items-center justify-center rounded-xl text-[13px] font-semibold ${
              i === day ? "bg-ink text-white" : "card text-[#344054]"
            }`}
          >
            {w}
            {i === todayIdx && <span className={`text-[10px] font-medium ${i === day ? "text-white/70" : "text-muted"}`}>today</span>}
          </Link>
        ))}
      </nav>

      {shown.map((s) => {
        const list = dayPlan.filter((p) => p.store_id === s.id).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        return (
          <section key={s.id}>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="section-title">{s.name}</h2>
              <span className="text-[13px] text-muted">{list.length ? `${list.length} on` : "nobody planned"}</span>
            </div>
            <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
              {list.map((p) => (
                <li key={p.id} className="flex items-center gap-3 pl-4">
                  <Link href={`/settings/employees/${p.user_id}/shifts`} className="flex min-h-13 flex-1 items-center gap-3">
                    <Avatar id={p.user_id} name={name.get(p.user_id) ?? ""} size="size-8 text-[12px]" />
                    <span className="flex-1 font-semibold">{name.get(p.user_id) ?? "Someone"}</span>
                    <span className="font-semibold tabular-nums">{shiftLabel(p)}</span>
                  </Link>
                  <form action={removeShift}>
                    <input type="hidden" name="shift_id" value={p.id} />
                    <input type="hidden" name="back" value={self} />
                    <button className="grid size-12 place-items-center text-faint" aria-label={`Take ${name.get(p.user_id)} off`}>
                      <X size={18} aria-hidden />
                    </button>
                  </form>
                </li>
              ))}
              <li>
                <details className="px-4">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center text-[14px] font-semibold text-accent [&::-webkit-details-marker]:hidden">
                    + Put someone on
                  </summary>
                  <form action={addShift} className="flex flex-col gap-2 pb-4">
                    <input type="hidden" name="store_id" value={s.id} />
                    <input type="hidden" name="weekday" value={day} />
                    <select name="user_id" required defaultValue="" className="field bg-white">
                      <option value="" disabled>
                        Who?
                      </option>
                      {active.map((e) => {
                        const at = onToday.get(e.id);
                        return (
                          <option key={e.id} value={e.id}>
                            {e.full_name}
                            {at ? ` (now ${storeName.get(at.store_id) === s.name ? "here" : `at ${storeName.get(at.store_id)}`} ${shiftLabel(at)})` : ""}
                          </option>
                        );
                      })}
                    </select>
                    <div className="flex items-center gap-2">
                      <input type="time" name="start" defaultValue="06:00" required className="field flex-1" />
                      <span className="text-muted">to</span>
                      <input type="time" name="end" defaultValue="14:00" required className="field flex-1" />
                    </div>
                    <button className="btn-secondary">Save</button>
                    <p className="text-[12px] text-muted">If they already work somewhere this day, this moves them here.</p>
                  </form>
                </details>
              </li>
            </ul>
          </section>
        );
      })}
    </>
  );
}
