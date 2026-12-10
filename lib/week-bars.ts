// Tiny coverage bars for the Stores tiles: one column per day, one segment per shift.
import { addDays } from "./pay";
import { dayRoster, type ScheduleData } from "./schedule";

export type BarDay = { day: string; segs: ("ok" | "gap")[] };

export function weekBars(storeId: string, firstDay: string, d: ScheduleData): BarDay[] {
  const mine = { ...d, shifts: d.shifts.filter((s) => s.store_id === storeId) };
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(firstDay, i);
    return { day, segs: dayRoster(day, mine).map((r) => (r.gaps > 0 ? "gap" : "ok")) };
  });
}
