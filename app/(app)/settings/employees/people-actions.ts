"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDollars } from "@/lib/money";
import { weekdayOf } from "@/lib/pay";

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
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
