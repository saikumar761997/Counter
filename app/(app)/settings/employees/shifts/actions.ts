"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canManageEmployee, getEmployee, listManagedStoreIds } from "@/lib/data";
import { weekdayOf } from "@/lib/pay";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{1,2}:\d{2}$/;

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
/** A store page can ask to come back to itself after a schedule change. */
function dest(form: FormData): string {
  const to = str(form, "back");
  return /^\/stores\/[0-9a-f-]+(\/week)?$/.test(to.split("?")[0]) ? to : "/settings/employees/shifts";
}
function back(params: Record<string, string>, path = "/settings/employees/shifts"): never {
  if (path.includes("?")) {
    const [base, q] = path.split("?");
    redirect(`${base}?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(q)), ...params }).toString()}`);
  }
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

/** Caller manages the shift's store, and may schedule this person (the owner may schedule themselves). */
async function check(shiftId: string, userId: string, day: string) {
  const me = await requireProfile("manager");
  if (!DAY.test(day)) back({ error: "Pick a day." });
  const supabase = await createClient();
  const { data: shift } = await supabase.from("store_shifts").select("id, store_id, name").eq("id", shiftId).maybeSingle();
  const managed = await listManagedStoreIds(me.id, me.role);
  if (!shift || !managed.has(shift.store_id as string)) back({ day, error: "You can't change that store's schedule." });
  const emp = userId ? await getEmployee(userId) : null;
  const self = emp?.id === me.id && me.role === "owner";
  if (!emp || !emp.active || (!self && !canManageEmployee(me, emp, managed))) back({ day, error: "You can't schedule that person." });
  return { me, supabase, shift: shift as { id: string; store_id: string; name: string }, emp, managed };
}

type Ctx = Awaited<ReturnType<typeof check>>;

async function takeOffInner(c: Ctx, userId: string, day: string, repeat: string) {
  const wd = weekdayOf(day);
  if (repeat === "week") {
    await c.supabase.from("shift_assignments").delete().eq("shift_id", c.shift.id).eq("user_id", userId).eq("weekday", wd);
    await c.supabase.from("shift_changes").delete().eq("shift_id", c.shift.id).eq("user_id", userId).eq("day", day);
    return;
  }
  const { data: weekly } = await c.supabase
    .from("shift_assignments")
    .select("id")
    .eq("shift_id", c.shift.id)
    .eq("user_id", userId)
    .eq("weekday", wd)
    .maybeSingle();
  if (weekly) {
    const { error } = await c.supabase
      .from("shift_changes")
      .upsert({ org_id: c.me.org_id, shift_id: c.shift.id, user_id: userId, day, kind: "remove", created_by: c.me.id }, { onConflict: "shift_id,user_id,day" });
    if (error) back({ day, error: error.message });
  } else {
    await c.supabase.from("shift_changes").delete().eq("shift_id", c.shift.id).eq("user_id", userId).eq("day", day);
  }
}

/** Fill: put someone on a shift for one day or every week. With replace_user_id it's a swap. */
export async function putOn(form: FormData) {
  const day = str(form, "day");
  const userId = str(form, "user_id");
  const repeat = str(form, "repeat") === "week" ? "week" : "day";
  const c = await check(str(form, "shift_id"), userId, day);
  const replace = str(form, "replace_user_id");
  if (replace) await takeOffInner(c, replace, day, repeat);

  const wd = weekdayOf(day);
  if (repeat === "week") {
    const { error } = await c.supabase
      .from("shift_assignments")
      .upsert({ org_id: c.me.org_id, shift_id: c.shift.id, user_id: userId, weekday: wd }, { onConflict: "shift_id,user_id,weekday", ignoreDuplicates: true });
    if (error) back({ day, error: error.message }, dest(form));
    await c.supabase.from("shift_changes").delete().eq("shift_id", c.shift.id).eq("user_id", userId).eq("day", day);
  } else {
    const { data: weekly } = await c.supabase
      .from("shift_assignments")
      .select("id")
      .eq("shift_id", c.shift.id)
      .eq("user_id", userId)
      .eq("weekday", wd)
      .maybeSingle();
    if (weekly) {
      await c.supabase.from("shift_changes").delete().eq("shift_id", c.shift.id).eq("user_id", userId).eq("day", day);
    } else {
      const { error } = await c.supabase
        .from("shift_changes")
        .upsert({ org_id: c.me.org_id, shift_id: c.shift.id, user_id: userId, day, kind: "add", created_by: c.me.id }, { onConflict: "shift_id,user_id,day" });
      if (error) back({ day, error: error.message }, dest(form));
    }
  }

  // Working a store means they can clock in there.
  if (c.emp.home_store_id !== c.shift.store_id && c.emp.id !== c.me.id) {
    const { data: has } = await c.supabase
      .from("store_access")
      .select("store_id")
      .eq("user_id", userId)
      .eq("store_id", c.shift.store_id)
      .eq("kind", "allowed")
      .maybeSingle();
    if (!has) await c.supabase.from("store_access").insert({ org_id: c.me.org_id, user_id: userId, store_id: c.shift.store_id, kind: "allowed" });
  }
  revalidatePath("/settings/employees", "layout");
  revalidatePath("/stores", "layout");
  back({ day, msg: `${c.emp.full_name.split(" ")[0]} is on ${c.shift.name.toLowerCase()}${repeat === "week" ? " every week" : ""}.`  }, dest(form));
}

export async function takeOff(form: FormData) {
  const day = str(form, "day");
  const userId = str(form, "user_id");
  const repeat = str(form, "repeat") === "week" ? "week" : "day";
  const c = await check(str(form, "shift_id"), userId, day);
  await takeOffInner(c, userId, day, repeat);
  revalidatePath("/settings/employees", "layout");
  revalidatePath("/stores", "layout");
  back({ day, msg: `${c.emp.full_name.split(" ")[0]} is off ${c.shift.name.toLowerCase()}${repeat === "week" ? " every week" : ""}.`  }, dest(form));
}

export async function addLeave(form: FormData) {
  const me = await requireProfile("manager");
  const day = str(form, "day");
  const userId = str(form, "user_id");
  const first = str(form, "first_day");
  const last = str(form, "last_day") || first;
  if (!DAY.test(first) || !DAY.test(last) || last < first) back({ day, error: "Pick the first and last day of leave." }, dest(form));
  const emp = await getEmployee(userId);
  if (!emp) back({ day, error: "Pick who's on leave." }, dest(form));
  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_leave")
    .insert({ org_id: me.org_id, user_id: userId, first_day: first, last_day: last, note: str(form, "note") || null, created_by: me.id });
  if (error) back({ day, error: error.message }, dest(form));
  revalidatePath("/settings/employees", "layout");
  revalidatePath("/stores", "layout");
  back({ day: DAY.test(day) ? day : first, msg: `${emp.full_name.split(" ")[0]} is on leave. Their shifts show as gaps.`  }, dest(form));
}

export async function removeLeave(form: FormData) {
  await requireProfile("manager");
  const day = str(form, "day");
  const supabase = await createClient();
  const { error } = await supabase.from("staff_leave").delete().eq("id", str(form, "leave_id"));
  if (error) back({ day, error: error.message }, dest(form));
  revalidatePath("/settings/employees", "layout");
  revalidatePath("/stores", "layout");
  const to = str(form, "back");
  if (to.startsWith("/settings/employees/")) redirect(`${to}?msg=Leave+removed.`);
  back({ day, msg: "Leave removed." }, dest(form));
}

// ---------------------------------------------------------------- shift times per store

const SETUP = "/settings/employees/shifts/setup";
/** Opened from one store's Setup: stay on that store. */
function setupBack(form: FormData): string {
  const only = str(form, "only");
  return /^[0-9a-f-]{36}$/.test(only) ? `${SETUP}?store=${only}` : SETUP;
}

export async function saveStoreShift(form: FormData) {
  const me = await requireProfile("manager");
  const id = str(form, "id");
  const storeId = str(form, "store_id");
  const name = str(form, "name");
  const start = str(form, "start");
  const end = str(form, "end");
  const needed = Number(str(form, "needed") || "1");
  if (!name) back({ error: "Give the shift a name, like Opening." }, setupBack(form));
  if (!TIME.test(start) || !TIME.test(end) || start === end) back({ error: "Pick a start and end time." }, setupBack(form));
  if (!(needed >= 1 && needed <= 5)) back({ error: "People needed is 1 to 5." }, setupBack(form));
  const managed = await listManagedStoreIds(me.id, me.role);
  if (!managed.has(storeId)) back({ error: "You can't change that store." }, setupBack(form));
  const supabase = await createClient();
  const row = { name: name.slice(0, 30), starts_at: start, ends_at: end, needed };
  const { error } = id
    ? await supabase.from("store_shifts").update(row).eq("id", id)
    : await supabase.from("store_shifts").insert({ ...row, org_id: me.org_id, store_id: storeId, sort: Number(start.split(":")[0]) });
  if (error) back({ error: error.message }, setupBack(form));
  revalidatePath("/settings/employees", "layout");
  revalidatePath("/stores", "layout");
  back({ msg: `Saved ${name}.` }, setupBack(form));
}

export async function removeStoreShift(form: FormData) {
  await requireProfile("manager");
  const supabase = await createClient();
  const { error } = await supabase.from("store_shifts").update({ active: false }).eq("id", str(form, "id"));
  if (error) back({ error: error.message }, setupBack(form));
  revalidatePath("/settings/employees", "layout");
  revalidatePath("/stores", "layout");
  back({ msg: "Shift removed." }, setupBack(form));
}
