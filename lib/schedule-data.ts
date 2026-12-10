import "server-only";
import { createClient } from "./supabase/server";
import type { Assignment, Leave, ScheduleData, ShiftChange, StoreShift } from "./schedule";

/** Shifts, the weekly pattern, one-day changes and leave between two days (inclusive). RLS limits to visible stores. */
export async function loadSchedule(firstDay: string, lastDay: string): Promise<ScheduleData> {
  const supabase = await createClient();
  const [shifts, assignments, changes, leaves] = await Promise.all([
    supabase.from("store_shifts").select("id, store_id, name, starts_at, ends_at, needed, sort").eq("active", true).order("sort").order("starts_at"),
    supabase.from("shift_assignments").select("id, shift_id, user_id, weekday"),
    supabase.from("shift_changes").select("id, shift_id, user_id, day, kind").gte("day", firstDay).lte("day", lastDay),
    supabase.from("staff_leave").select("id, user_id, first_day, last_day, note").lte("first_day", lastDay).gte("last_day", firstDay),
  ]);
  return {
    shifts: (shifts.data ?? []) as StoreShift[],
    assignments: (assignments.data ?? []) as Assignment[],
    changes: (changes.data ?? []) as ShiftChange[],
    leaves: (leaves.data ?? []) as Leave[],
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
