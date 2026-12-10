import Link from "next/link";
import { ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canManageEmployee, listEmployees, listManagedStoreIds, listStores } from "@/lib/data";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { addDays, shiftLabel, weekdayOf } from "@/lib/pay";
import { candidates, dayGaps, dayRoster, onLeave, weekMinutes } from "@/lib/schedule";
import { loadSchedule, storesByPerson } from "@/lib/schedule-data";
import { displayPhone } from "@/lib/people";
import { shortStoreName, sortStores, storeColors } from "@/lib/store-colors";
import { avatarColors } from "@/lib/now";
import { Notice } from "@/components/ui/Notice";
import { ScheduleDay, type DayStore } from "./ScheduleDay";

function nowMs(): number {
  return Date.now();
}
const WD = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ day?: string; msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const sp = await searchParams;
  const today = businessDate(new Date(nowMs()));
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today;
  const monday = addDays(day, -weekdayOf(day));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const [employees, allStores, managed, data] = await Promise.all([
    listEmployees(),
    listStores(),
    listManagedStoreIds(me.id, me.role),
    loadSchedule(monday, addDays(monday, 6)),
  ]);
  const stores = sortStores(allStores.filter((s) => s.active && managed.has(s.id)));
  const storeIds = new Set(stores.map((s) => s.id));
  const mine = { ...data, shifts: data.shifts.filter((s) => storeIds.has(s.store_id)) };
  const colors = storeColors(allStores);
  const shortName = new Map(allStores.map((s) => [s.id, shortStoreName(s.name)]));
  const empBy = new Map(employees.map((e) => [e.id, e]));
  const schedulable = employees.filter((e) => e.active && (canManageEmployee(me, e, managed) || (e.id === me.id && me.role === "owner")));
  const knows = await storesByPerson(schedulable);
  const people = schedulable.map((e) => ({ id: e.id, name: e.full_name, stores: knows.get(e.id) ?? new Set<string>() }));
  const week = weekMinutes(monday, data);
  const roster = dayRoster(day, data);
  const dayLabel = formatDay(day);
  const gapsByDay = days.map((d) => dayGaps(d, mine));

  const person = (id: string) => {
    const e = empBy.get(id);
    return {
      id,
      name: e?.full_name ?? "Someone",
      phone: e ? (displayPhone(e)?.e164 ?? null) : null,
      color: avatarColors(id),
      weekMin: week.get(id) ?? 0,
    };
  };

  const dayStores: DayStore[] = stores
    .map((s) => {
      const c = colors.get(s.id)!;
      const shifts = roster
        .filter((r) => r.shift.store_id === s.id)
        .map((r) => ({
          id: r.shift.id,
          name: r.shift.name,
          times: shiftLabel(r.shift),
          needed: r.shift.needed,
          gaps: r.gaps,
          people: r.people.map((p) => ({
            ...person(p.user_id),
            onLeave: p.onLeave,
            leaveId: p.onLeave ? (onLeave(data.leaves, p.user_id, day)?.id ?? null) : null,
            oneDay: p.oneDay,
            clockedIn: p.clockedIn ? formatTime(p.clockedIn) : null,
          })),
          candidates: candidates(r.shift, day, roster, people, week, data.leaves, shortName).map((cd) => ({
            ...cd,
            phone: person(cd.id).phone,
            color: avatarColors(cd.id),
          })),
        }));
      return { id: s.id, name: shortStoreName(s.name), ...c, shifts, gaps: shifts.reduce((n, x) => n + x.gaps, 0) };
    })
    .sort((a, b) => Number(b.gaps > 0) - Number(a.gaps > 0));
  const totalGaps = dayStores.reduce((n, s) => n + s.gaps, 0);
  const noShifts = dayStores.filter((s) => s.shifts.length === 0);

  return (
    <>
      <Link href="/settings/employees" className="text-sm font-semibold text-muted">← People</Link>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-[28px] leading-tight font-bold">Schedule</h1>
        <span className="flex items-center text-[14px] font-semibold text-muted">
          <Link href={`/settings/employees/shifts?day=${addDays(monday, -7)}`} className="grid size-10 place-items-center" aria-label="Last week">
            <ChevronLeft size={20} aria-hidden />
          </Link>
          {formatDay(monday).replace(/^\w+ /, "")} – {addDays(monday, 6).slice(-2).replace(/^0/, "")}
          <Link href={`/settings/employees/shifts?day=${addDays(monday, 7)}`} className="grid size-10 place-items-center" aria-label="Next week">
            <ChevronRight size={20} aria-hidden />
          </Link>
        </span>
      </div>
      <Notice msg={sp.msg} error={sp.error} />

      <nav className="-mt-2 grid grid-cols-7 gap-1.5">
        {days.map((d, i) => {
          const sel = d === day;
          const g = gapsByDay[i];
          const past = d < today;
          return (
            <Link
              key={d}
              href={`/settings/employees/shifts?day=${d}`}
              className={`flex flex-col items-center rounded-2xl pt-2 pb-1.5 ${sel ? "bg-ink text-white" : "card"} ${past && !sel ? "opacity-55" : ""}`}
            >
              <span className={`text-[10.5px] font-bold ${sel ? "text-[#98a2b3]" : d === today ? "text-accent" : "text-faint"}`}>{WD[i]}</span>
              <span className="font-heading text-[18px] leading-tight font-extrabold">{Number(d.slice(-2))}</span>
              <span
                className={`mt-1 grid h-[18px] min-w-5 place-items-center rounded-full px-1 text-[10.5px] font-extrabold ${
                  g > 0 ? (sel ? "bg-[#55160c] text-[#fda29b]" : "bg-[#fef3f2] text-[#d92d20]") : sel ? "bg-[#1f3a2c] text-[#75e0a7]" : "bg-[#ecfdf3] text-ok"
                }`}
              >
                {g > 0 ? g : "✓"}
              </span>
            </Link>
          );
        })}
      </nav>

      {totalGaps > 0 ? (
        <p className="-mt-2 rounded-2xl bg-[#fef3f2] px-4 py-3 text-[14px] font-bold text-[#b42318]">
          ⚠️ {DAY_NAMES[weekdayOf(day)]}: {totalGaps} {totalGaps === 1 ? "shift needs" : "shifts need"} someone
        </p>
      ) : (
        mine.shifts.length > 0 && (
          <p className="-mt-2 rounded-2xl bg-[#ecfdf3] px-4 py-3 text-[14px] font-bold text-ok">✓ {dayLabel}: every store is covered</p>
        )
      )}

      <ScheduleDay day={day} dayLabel={dayLabel} weekdayName={DAY_NAMES[weekdayOf(day)]} stores={dayStores} />

      {noShifts.length > 0 && (
        <p className="-mt-2 px-1 text-[13px] text-muted">
          {noShifts.map((s) => s.name).join(", ")} {noShifts.length === 1 ? "has" : "have"} no shift times yet.
        </p>
      )}
      <Link href="/settings/employees/shifts/setup" className="card flex min-h-13 items-center gap-3 px-4 font-semibold active:bg-canvas">
        <Settings2 size={18} className="text-muted" aria-hidden />
        <span className="flex-1">Shift times for each store</span>
        <ChevronRight size={18} className="text-faint" aria-hidden />
      </Link>
    </>
  );
}
