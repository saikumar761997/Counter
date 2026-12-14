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

/** Owner and HR: hourly rate. Blank removes it. */
export async function savePayRate(form: FormData) {
  const me = await requireProfile("hr");
  const empId = str(form, "id");
  const path = `/settings/employees/${empId}`;
  const raw = str(form, "rate");
  const methodRaw = str(form, "pay_method");
  const method = methodRaw === "check" || methodRaw === "cash" ? methodRaw : null;
  const cents = raw ? parseDollars(raw) : null;
  if (raw && (cents === null || cents <= 0 || cents > 100000)) back(path, { error: "Enter an hourly rate like 15.50." });
  const supabase = await createClient();
  const { error } = await supabase
    .from("employee_pay")
    .upsert({ user_id: empId, org_id: me.org_id, hourly_rate_cents: cents, pay_method: method, updated_by: me.id, updated_at: new Date().toISOString() });
  if (error) back(path, { error: error.message });
  revalidatePath("/settings/employees", "layout");
  back(path, { msg: "Pay saved." });
}

/** Owner and HR: weekly or every two weeks, and which Monday a period starts. */
export async function savePaySettings(form: FormData) {
  const me = await requireProfile("hr");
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

/** Owner and HR: mark a person's pay for a period as handed over (check or cash). */
export async function markPaid(form: FormData) {
  const me = await requireProfile("hr");
  const userId = str(form, "user_id");
  const start = str(form, "period_start");
  const method = str(form, "method");
  const amount = Number(str(form, "amount_cents"));
  const checkNo = str(form, "check_no");
  const path = `/settings/employees/pay?day=${start}`;
  if (method !== "check" && method !== "cash") back(path, { error: "Pick check or cash first." });
  if (!Number.isInteger(amount) || amount < 0) back(path, { error: "That amount doesn't look right." });
  const supabase = await createClient();
  const { error } = await supabase.from("payouts").upsert(
    { org_id: me.org_id, user_id: userId, period_start: start, method, amount_cents: amount, check_no: checkNo || null, paid_by: me.id, paid_at: new Date().toISOString() },
    { onConflict: "user_id,period_start" },
  );
  if (error) back(path, { error: error.message });
  revalidatePath("/settings/employees/pay");
  redirect(`${path}#paid-${userId}`);
}

/** Owner and HR: undo a paid mark. */
export async function unmarkPaid(form: FormData) {
  await requireProfile("hr");
  const userId = str(form, "user_id");
  const start = str(form, "period_start");
  const supabase = await createClient();
  await supabase.from("payouts").delete().eq("user_id", userId).eq("period_start", start);
  revalidatePath("/settings/employees/pay");
  redirect(`/settings/employees/pay?day=${start}#paid-${userId}`);
}
