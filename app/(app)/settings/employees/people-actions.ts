"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canManageEmployee, getEmployee, listManagedStoreIds } from "@/lib/data";
import { parseDollars } from "@/lib/money";
import { weekdayOf } from "@/lib/pay";

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}
const TIME = /^\d{1,2}:\d{2}$/;

async function manageable(empId: string, path: string) {
  const me = await requireProfile("manager");
  const emp = await getEmployee(empId);
  const managed = await listManagedStoreIds(me.id, me.role);
  // The owner often works the counter too, so they can plan their own shifts.
  const self = emp?.id === me.id && me.role === "owner";
  if (!emp || (!self && !canManageEmployee(me, emp, managed))) back(path, { error: "You can't change that person." });
  return { me, emp, managed };
}

/** Working a shift at a store means they need to be allowed to clock in there. */
async function ensureAllowed(orgId: string, empId: string, home: string | null, storeIds: string[], managed: Set<string>) {
  const supabase = await createClient();
  const { data } = await supabase.from("store_access").select("store_id").eq("user_id", empId).eq("kind", "allowed");
  const have = new Set((data ?? []).map((r) => r.store_id as string));
  const add = [...new Set(storeIds)].filter((s) => s !== home && !have.has(s) && managed.has(s));
  if (add.length) {
    await supabase.from("store_access").insert(add.map((store_id) => ({ org_id: orgId, user_id: empId, store_id, kind: "allowed" })));
  }
}

/** Person page: the whole week at once. Day with no store = off. */
export async function saveWeekShifts(form: FormData) {
  const empId = str(form, "id");
  const path = `/settings/employees/${empId}/shifts`;
  const { me, emp, managed } = await manageable(empId, path);
  const supabase = await createClient();

  const upserts: { org_id: string; user_id: string; store_id: string; weekday: number; starts_at: string; ends_at: string }[] = [];
  const offDays: number[] = [];
  for (let d = 0; d < 7; d++) {
    const store = str(form, `store_${d}`);
    if (!store) {
      offDays.push(d);
      continue;
    }
    const start = str(form, `start_${d}`);
    const end = str(form, `end_${d}`);
    if (!TIME.test(start) || !TIME.test(end) || start === end) back(path, { error: "Give each working day a start and end time." });
    if (!managed.has(store)) back(path, { error: "You can only plan shifts at stores you manage." });
    upserts.push({ org_id: me.org_id, user_id: empId, store_id: store, weekday: d, starts_at: start, ends_at: end });
  }

  if (offDays.length) {
    const { error } = await supabase.from("shift_plan").delete().eq("user_id", empId).in("weekday", offDays);
    if (error) back(path, { error: error.message });
  }
  if (upserts.length) {
    const { error } = await supabase.from("shift_plan").upsert(upserts, { onConflict: "user_id,weekday" });
    if (error) back(path, { error: "Couldn't save shifts. " + error.message });
  }
  await ensureAllowed(me.org_id, empId, emp.home_store_id, upserts.map((u) => u.store_id), managed);
  revalidatePath("/settings/employees", "layout");
  back(`/settings/employees/${empId}`, { msg: "Shifts saved." });
}

/** Owner only: hourly rate. Blank removes it. */
export async function savePayRate(form: FormData) {
  const me = await requireProfile("owner");
  const empId = str(form, "id");
  const path = `/settings/employees/${empId}`;
  const raw = str(form, "rate");
  const supabase = await createClient();
  if (!raw) {
    await supabase.from("employee_pay").delete().eq("user_id", empId);
    revalidatePath("/settings/employees", "layout");
    back(path, { msg: "Pay rate removed." });
  }
  const cents = parseDollars(raw);
  if (cents === null || cents <= 0 || cents > 100000) back(path, { error: "Enter an hourly rate like 15.50." });
  const { error } = await supabase
    .from("employee_pay")
    .upsert({ user_id: empId, org_id: me.org_id, hourly_rate_cents: cents, updated_by: me.id, updated_at: new Date().toISOString() });
  if (error) back(path, { error: error.message });
  revalidatePath("/settings/employees", "layout");
  back(path, { msg: "Pay rate saved." });
}

/** Owner only: weekly or every two weeks, and which Monday a period starts. */
export async function savePaySettings(form: FormData) {
  const me = await requireProfile("owner");
  const path = "/settings/employees/pay";
  const kind = str(form, "kind");
  const anchor = str(form, "anchor");
  if (kind !== "weekly" && kind !== "biweekly") back(path, { error: "Pick how often you pay." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor) || weekdayOf(anchor) !== 0) back(path, { error: "Pick a Monday that starts a pay period." });
  const supabase = await createClient();
  const { error } = await supabase.from("orgs").update({ pay_period: kind, pay_period_anchor: anchor }).eq("id", me.org_id);
  if (error) back(path, { error: error.message });
  revalidatePath(path);
  back(path, { msg: "Pay period saved." });
}

/** Shifts board sheet: one person, one day (or Mon-Fri): a store and times, or off. */
export async function setDayShift(form: FormData) {
  const path = "/settings/employees/shifts";
  const empId = str(form, "user_id");
  const weekday = Number(str(form, "weekday"));
  const store = str(form, "store_id");
  const start = str(form, "start");
  const end = str(form, "end");
  const days = str(form, "apply") === "weekdays" ? [0, 1, 2, 3, 4] : [weekday];
  if (!(weekday >= 0 && weekday <= 6)) back(path, { error: "Pick a day." });
  const { me, emp, managed } = await manageable(empId, path);
  const supabase = await createClient();
  const first = emp.full_name.split(" ")[0];

  if (!store || str(form, "off") === "1") {
    const { error } = await supabase.from("shift_plan").delete().eq("user_id", empId).in("weekday", days);
    if (error) back(path, { error: error.message });
    revalidatePath("/settings/employees", "layout");
    back(path, { msg: `${first} is off.` });
  }
  if (!managed.has(store)) back(path, { error: "You can only plan shifts at stores you manage." });
  if (!TIME.test(start) || !TIME.test(end) || start === end) back(path, { error: "Pick a start and end time." });
  const { error } = await supabase.from("shift_plan").upsert(
    days.map((d) => ({ org_id: me.org_id, user_id: empId, store_id: store, weekday: d, starts_at: start, ends_at: end })),
    { onConflict: "user_id,weekday" },
  );
  if (error) back(path, { error: "Couldn't save. " + error.message });
  if (emp.id !== me.id) await ensureAllowed(me.org_id, empId, emp.home_store_id, [store], managed);
  revalidatePath("/settings/employees", "layout");
  back(path, { msg: `Saved ${first}.` });
}
