import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { canManageEmployee, listEmployees, listManagedStoreIds, listStores } from "@/lib/data";
import { businessDate } from "@/lib/business-date";
import { shiftMinutes, weekdayOf } from "@/lib/pay";
import { listShiftPlan } from "@/lib/people";
import { shortStoreName, sortStores, storeColors } from "@/lib/store-colors";
import { avatarColors } from "@/lib/now";
import { Notice } from "@/components/ui/Notice";
import { ShiftBoard, type BoardPerson, type BoardShift, type BoardStore } from "./ShiftBoard";

function nowMs(): number {
  return Date.now();
}
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "Saturday and Sunday", "Mon, Tue and Wed" */
function dayList(days: number[]): string {
  const names = days.length > 2 ? days.map((d) => DAY_NAMES[d].slice(0, 3)) : days.map((d) => DAY_NAMES[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
}

export default async function ShiftsBoardPage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { msg, error } = await searchParams;
  const todayIdx = weekdayOf(businessDate(new Date(nowMs())));
  const [employees, allStores, plan, managed] = await Promise.all([listEmployees(), listStores(), listShiftPlan(), listManagedStoreIds(me.id, me.role)]);

  const colors = storeColors(allStores);
  const mine = sortStores(allStores.filter((s) => s.active && managed.has(s.id)));
  const stores: BoardStore[] = mine.map((s) => ({ id: s.id, short: shortStoreName(s.name), ...colors.get(s.id)! }));
  const storeRank = new Map(mine.map((s, i) => [s.id, i]));
  const editable = employees.filter((e) => e.active && (canManageEmployee(me, e, managed) || (e.id === me.id && me.role === "owner")));
  const ids = new Set(editable.map((e) => e.id));
  const shifts: BoardShift[] = plan
    .filter((p) => ids.has(p.user_id) && storeRank.has(p.store_id))
    .map((p) => ({ user_id: p.user_id, store_id: p.store_id, weekday: p.weekday, start: p.starts_at.slice(0, 5), end: p.ends_at.slice(0, 5) }));
  const minutes = new Map<string, number>();
  for (const p of plan) minutes.set(p.user_id, (minutes.get(p.user_id) ?? 0) + shiftMinutes(p));

  // Home store first, then name; the owner last.
  const people: BoardPerson[] = editable
    .sort(
      (a, b) =>
        Number(a.role === "owner") - Number(b.role === "owner") ||
        (storeRank.get(a.home_store_id ?? "") ?? 99) - (storeRank.get(b.home_store_id ?? "") ?? 99) ||
        a.full_name.localeCompare(b.full_name),
    )
    .map((e) => ({
      id: e.id,
      name: e.full_name,
      home: e.home_store_id,
      color: avatarColors(e.id),
      minutes: minutes.get(e.id) ?? 0,
    }));

  const gaps = stores
    .map((s) => ({ s, days: [0, 1, 2, 3, 4, 5, 6].filter((d) => !shifts.some((x) => x.store_id === s.id && x.weekday === d)) }))
    .filter((g) => g.days.length > 0 && g.days.length < 7);
  const empty = stores.filter((s) => !shifts.some((x) => x.store_id === s.id));

  return (
    <>
      <Link href="/settings/employees" className="text-sm font-semibold text-muted">← People</Link>
      <div>
        <h1 className="font-heading text-[28px] leading-tight font-bold">Shifts</h1>
        <p className="text-muted">Everyone&apos;s usual week. Tap any box to change it.</p>
      </div>
      <Notice msg={msg} error={error} />

      <div className="-mt-2 flex flex-wrap gap-1.5">
        {stores.map((s) => (
          <span key={s.id} className="card flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold">
            <span className="size-2 rounded-full" style={{ background: s.dot }} />
            {s.short}
          </span>
        ))}
      </div>

      <ShiftBoard stores={stores} people={people} shifts={shifts} todayIdx={todayIdx} />

      {(gaps.length > 0 || (empty.length > 0 && shifts.length > 0)) && (
        <section className="card flex flex-col gap-2 px-4 py-3">
          {gaps.map((g) => (
            <p key={g.s.id} className="flex gap-2.5 text-[14px]">
              <span aria-hidden>⚠️</span>
              <span>
                <b style={{ color: g.s.fg }}>{g.s.short}</b> has nobody {dayList(g.days)}.
              </span>
            </p>
          ))}
          {shifts.length > 0 &&
            empty.map((s) => (
              <p key={s.id} className="flex gap-2.5 text-[14px] text-muted">
                <span aria-hidden>○</span>
                <span>
                  <b>{s.short}</b> has no shifts planned yet.
                </span>
              </p>
            ))}
        </section>
      )}
      <p className="-mt-2 px-1 text-[13px] text-muted">
        Putting someone on another store lets them clock in there too. Planned hours are a guide. Pay always comes from clock-ins.
      </p>
    </>
  );
}
