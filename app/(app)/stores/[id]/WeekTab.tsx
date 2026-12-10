import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { canManageEmployee, listEmployees, listStores, type Store } from "@/lib/data";
import type { Profile } from "@/lib/auth";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { addDays, shiftLabel, weekdayOf } from "@/lib/pay";
import { candidates, dayGaps, dayRoster, onLeave, weekMinutes } from "@/lib/schedule";
import { loadSchedule, storesByPerson } from "@/lib/schedule-data";
import { displayPhone } from "@/lib/people";
import { avatarColors } from "@/lib/now";
import { shortStoreName, storeColors } from "@/lib/store-colors";
import { ScheduleDay, type DayStore } from "../../settings/employees/shifts/ScheduleDay";

const WD = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** One store's calendar: pick a day, see its shifts, fill gaps with the same sheet as the Schedule page. */
export async function WeekTab({ store, me, managed, day: wanted, now }: { store: Store; me: Profile; managed: Set<string>; day?: string; now: Date }) {
  const today = businessDate(now);
  const day = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : today;
  const monday = addDays(day, -weekdayOf(day));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const base = `/stores/${store.id}?tab=week`;

  const [employees, allStores, data] = await Promise.all([listEmployees(), listStores(), loadSchedule(monday, addDays(monday, 6))]);
  const mine = { ...data, shifts: data.shifts.filter((s) => s.store_id === store.id) };
  const shortName = new Map(allStores.map((s) => [s.id, shortStoreName(s.name)]));
  const empBy = new Map(employees.map((e) => [e.id, e]));
  const schedulable = employees.filter((e) => e.active && (canManageEmployee(me, e, managed) || (e.id === me.id && me.role === "owner")));
  const knows = await storesByPerson(schedulable);
  const people = schedulable.map((e) => ({ id: e.id, name: e.full_name, stores: knows.get(e.id) ?? new Set<string>() }));
  const week = weekMinutes(monday, data);
  // Candidates need every store's roster, so someone busy at Derry shows as busy.
  const roster = dayRoster(day, data);
  const gapsByDay = days.map((d) => dayGaps(d, mine));
  const weekGaps = gapsByDay.reduce((a, b) => a + b, 0);
  const c = storeColors(allStores).get(store.id)!;

  const person = (id: string) => {
    const e = empBy.get(id);
    return { id, name: e?.full_name ?? "Someone", phone: e ? (displayPhone(e)?.e164 ?? null) : null, color: avatarColors(id), weekMin: week.get(id) ?? 0 };
  };
  const shifts = roster
    .filter((r) => r.shift.store_id === store.id)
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
      candidates: candidates(r.shift, day, roster, people, week, data.leaves, shortName).map((cd) => ({ ...cd, phone: person(cd.id).phone, color: avatarColors(cd.id) })),
    }));
  const dayStore: DayStore = { id: store.id, name: formatDay(day), ...c, shifts, gaps: shifts.reduce((n, x) => n + x.gaps, 0) };

  return (
    <>
      <div className="-mt-2 flex items-center justify-between">
        <span className="flex items-center text-[15px] font-bold whitespace-nowrap">
          <Link href={`${base}&day=${addDays(monday, -7)}`} className="grid size-9 place-items-center text-muted" aria-label="Last week">
            <ChevronLeft size={20} aria-hidden />
          </Link>
          {formatDay(monday).replace(/^\w+,? /, "")} – {Number(addDays(monday, 6).slice(-2))}
          <Link href={`${base}&day=${addDays(monday, 7)}`} className="grid size-9 place-items-center text-muted" aria-label="Next week">
            <ChevronRight size={20} aria-hidden />
          </Link>
        </span>
        {mine.shifts.length > 0 &&
          (weekGaps ? (
            <span className="pill bg-[#fef3f2] text-[#d92d20]">
              <span className="size-1.5 rounded-full bg-current" />
              {weekGaps} {weekGaps === 1 ? "shift needs" : "shifts need"} someone
            </span>
          ) : (
            <span className="pill bg-[#ecfdf3] text-ok">✓ Week covered</span>
          ))}
      </div>

      {mine.shifts.length === 0 ? (
        <Link href={`/settings/employees/shifts/setup?store=${store.id}`} className="card block px-4 py-4">
          <span className="block font-semibold">No shift times yet</span>
          <span className="block text-[13px] text-muted">Add this store&apos;s shifts, like Opening and Closing, to plan the week.</span>
        </Link>
      ) : (
        <>
          <nav className="-mt-2 grid grid-cols-7 gap-1.5">
            {days.map((d, i) => {
              const sel = d === day;
              const g = gapsByDay[i];
              return (
                <Link
                  key={d}
                  href={`${base}&day=${d}`}
                  className={`flex flex-col items-center rounded-2xl pt-2 pb-1.5 ${sel ? "bg-ink text-white" : "card"} ${d < today && !sel ? "opacity-55" : ""}`}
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
          <ScheduleDay day={day} dayLabel={formatDay(day)} weekdayName={DAY_NAMES[weekdayOf(day)]} back={`/stores/${store.id}?tab=week`} stores={[dayStore]} />
        </>
      )}
      <Link href={`/settings/employees/shifts?day=${day}`} className="text-center text-[13px] font-semibold text-muted">
        See every store on {formatDay(day)}
      </Link>
    </>
  );
}
