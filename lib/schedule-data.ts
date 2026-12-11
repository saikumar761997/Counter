import "server-only";
import { createClient } from "./supabase/server";
import type { Assignment, ClockIn, Leave, ScheduleData, ShiftChange, StoreShift } from "./schedule";
import { addDays } from "./pay";
import { businessDate } from "./business-date";
import { nyMinutes } from "./now";

/** Shifts, the weekly pattern, one-day changes and leave between two days (inclusive). RLS limits to visible stores. */
export async function loadSchedule(firstDay: string, lastDay: string): Promise<ScheduleData> {
  const supabase = await createClient();
  const [shifts, assignments, changes, leaves, entries] = await Promise.all([
    supabase.from("store_shifts").select("id, store_id, name, starts_at, ends_at, needed, sort").eq("active", true).order("sort").order("starts_at"),
    supabase.from("shift_assignments").select("id, shift_id, user_id, weekday"),
    supabase.from("shift_changes").select("id, shift_id, user_id, day, kind").gte("day", firstDay).lte("day", lastDay),
    supabase.from("staff_leave").select("id, user_id, first_day, last_day, note").lte("first_day", lastDay).gte("last_day", firstDay),
    // Clock-ins in the range (a day either side for time zones); only past and today have any.
    supabase
      .from("time_entries")
      .select("user_id, store_id, clock_in")
      .gte("clock_in", `${addDays(firstDay, -1)}T00:00:00Z`)
      .lte("clock_in", `${addDays(lastDay, 1)}T23:59:59Z`)
      .limit(5000),
  ]);
  const clockIns: ClockIn[] = ((entries.data ?? []) as { user_id: string; store_id: string; clock_in: string }[])
    .map((e) => ({ ...e, day: businessDate(e.clock_in), min: nyMinutes(new Date(e.clock_in)) }))
    // The day after the range too: a late clock-in after midnight covers the last night's overnight shift.
    .filter((c) => c.day >= firstDay && c.day <= addDays(lastDay, 1));
  return {
    shifts: (shifts.data ?? []) as StoreShift[],
    assignments: (assignments.data ?? []) as Assignment[],
    changes: (changes.data ?? []) as ShiftChange[],
    leaves: (leaves.data ?? []) as Leave[],
    clockIns,
  };
}

/** Stores each person can work at (home + allowed), for "knows this store". */
export async function storesByPerson(employees: { id: string; home_store_id: string | null }[]): Promise<Map<string, Set<string>>> {
  const supabase = await createClient();
  const { data } = await supabase.from("store_access").select("user_id, store_id").eq("kind", "allowed");
  const out = new Map(employees.map((e) => [e.id, new Set(e.home_store_id ? [e.home_store_id] : [])]));
  for (const r of data ?? []) out.get(r.user_id as string)?.add(r.store_id as string);
  return out;
}
