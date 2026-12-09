"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { localToIso } from "@/lib/business-date";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function go(path: string, params?: Record<string, string>): never {
  redirect(params ? `${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(params).toString()}` : path);
}
/** Only send people back to pages inside the app. */
function back(form: FormData, fallback = "/"): string {
  const to = str(form, "back");
  return to.startsWith("/") && !to.startsWith("//") ? to : fallback;
}

export async function clockIn(form: FormData) {
  await requireProfile();
  const storeId = str(form, "store_id");
  if (!UUID.test(storeId)) go("/", { error: "Pick a store." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("clock_in", { p_store: storeId });
  if (error) go("/", { error: error.message });
  go("/", { msg: "Clocked in." });
}

export async function clockOut(form?: FormData) {
  await requireProfile();
  const to = form ? back(form, "/") : "/";
  const supabase = await createClient();
  const { error } = await supabase.rpc("clock_out");
  if (error) go(to, { error: error.message });
  go(to, { msg: "Clocked out. Thanks!" });
}

export async function addShiftNote(form: FormData) {
  const me = await requireProfile();
  const storeId = str(form, "store_id");
  const body = str(form, "body");
  if (!UUID.test(storeId)) go("/", { error: "Pick a store." });
  if (!body) go("/", { error: "Write the note first." });
  if (body.length > 1000) go("/", { error: "Keep notes under 1,000 characters." });
  const supabase = await createClient();
  const { error } = await supabase
    .from("shift_notes")
    .insert({ org_id: me.org_id, store_id: storeId, author_id: me.id, body });
  if (error) go("/", { error: "Couldn't save the note. Try again." });
  go("/", { msg: "Note saved for the next shift." });
}

export async function requestPunchFix(form: FormData) {
  await requireProfile();
  const entryId = str(form, "entry_id");
  const field = str(form, "field");
  const iso = localToIso(str(form, "date"), str(form, "time"));
  const reason = str(form, "reason");
  const to = back(form, "/timesheet");
  if (!UUID.test(entryId) || (field !== "clock_in" && field !== "clock_out")) go(to, { error: "Something went wrong." });
  if (!iso) go(to, { error: "Enter the date and time you actually clocked in or out." });
  if (!reason) go(to, { error: "Add a short reason, like “forgot to clock out”." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_punch_fix", {
    p_entry: entryId,
    p_field: field,
    p_time: iso,
    p_reason: reason,
  });
  if (error) go(to, { error: error.message });
  go(to, { msg: "Sent to your manager." });
}

export async function decidePunchFix(form: FormData) {
  await requireProfile("manager");
  const fixId = str(form, "fix_id");
  const approve = str(form, "decision") === "approve";
  const to = back(form, "/timesheet");
  if (!UUID.test(fixId)) go(to, { error: "Something went wrong." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_punch_fix", { p_fix: fixId, p_approve: approve });
  if (error) go(to, { error: error.message });
  go(to, { msg: approve ? "Approved. Hours updated." : "Rejected." });
}

/** Tick or untick an opening-checklist task for the current shift. */
export async function toggleOpeningTask(form: FormData) {
  const me = await requireProfile();
  const taskId = str(form, "task_id");
  const entryId = str(form, "entry_id");
  const storeId = str(form, "store_id");
  const label = str(form, "label");
  const done = str(form, "done") === "1";
  if (!UUID.test(taskId) || !UUID.test(entryId) || !UUID.test(storeId)) go("/", { error: "Something went wrong." });
  const supabase = await createClient();
  if (done) {
    await supabase.from("checklist_ticks").delete().eq("time_entry_id", entryId).eq("task_id", taskId);
  } else {
    const { error } = await supabase.from("checklist_ticks").insert({
      org_id: me.org_id,
      store_id: storeId,
      task_id: taskId,
      kind: "opening",
      label,
      user_id: me.id,
      time_entry_id: entryId,
    });
    // 23505 = already ticked (double tap). Fine.
    if (error && error.code !== "23505") go("/", { error: "Couldn't save that. Try again." });
  }
  revalidatePath("/");
  go("/");
}

/** Tick or untick an opening task without a page reload (the home screen updates on its own). */
export async function setOpeningTask(input: { taskId: string; entryId: string; storeId: string; label: string; done: boolean }) {
  const me = await requireProfile();
  const { taskId, entryId, storeId, label, done } = input;
  if (!UUID.test(taskId) || !UUID.test(entryId) || !UUID.test(storeId)) return { ok: false };
  const supabase = await createClient();
  if (!done) {
    const { error } = await supabase.from("checklist_ticks").delete().eq("time_entry_id", entryId).eq("task_id", taskId);
    return { ok: !error };
  }
  const { error } = await supabase.from("checklist_ticks").insert({
    org_id: me.org_id,
    store_id: storeId,
    task_id: taskId,
    kind: "opening",
    label: label.slice(0, 200),
    user_id: me.id,
    time_entry_id: entryId,
  });
  return { ok: !error || error.code === "23505" };
}

/** Employee fixes their own shift: no reason, no approval. Original times are kept. */
export async function fixMyTime(form: FormData) {
  await requireProfile();
  const entryId = str(form, "entry_id");
  const to = back(form, "/timesheet");
  if (!UUID.test(entryId)) go(to, { error: "Something went wrong." });
  const clockIn = localToIso(str(form, "in_date"), str(form, "in_time"));
  if (!clockIn) go(to, { error: "Enter when you started." });
  const outDate = str(form, "out_date");
  const outTime = str(form, "out_time");
  const stillHere = str(form, "still_here") === "1";
  let clockOut: string | null = null;
  if (!stillHere) {
    clockOut = localToIso(outDate, outTime);
    if (!clockOut) go(to, { error: "Enter when you finished." });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("fix_my_time", { p_entry: entryId, p_clock_in: clockIn, p_clock_out: clockOut });
  if (error) go(to, { error: error.message });
  revalidatePath("/timesheet");
  go(to, { msg: "Time saved." });
}

/** Employee adds a shift they forgot to clock in for. */
export async function addMissedShift(form: FormData) {
  await requireProfile();
  const storeId = str(form, "store_id");
  const to = back(form, "/timesheet");
  if (!UUID.test(storeId)) go(to, { error: "Pick a store." });
  const date = str(form, "date");
  const clockIn = localToIso(date, str(form, "in_time"));
  let clockOut = localToIso(date, str(form, "out_time"));
  if (!clockIn || !clockOut) go(to, { error: "Enter when you started and finished." });
  // Finished after midnight: the end is on the next day.
  if (clockOut <= clockIn) clockOut = new Date(new Date(clockOut).getTime() + 86_400_000).toISOString();
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_missed_shift", { p_store: storeId, p_clock_in: clockIn, p_clock_out: clockOut });
  if (error) go(to, { error: error.message });
  revalidatePath("/timesheet");
  go(to, { msg: "Shift added." });
}

/** Manager/owner clocks out someone who forgot. */
export async function managerClockOut(form: FormData) {
  await requireProfile("manager");
  const entryId = str(form, "entry_id");
  const to = back(form, "/now");
  if (!UUID.test(entryId)) go(to, { error: "Something went wrong." });
  const iso = localToIso(str(form, "date"), str(form, "time"));
  if (!iso) go(to, { error: "Enter the clock-out time." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("manager_clock_out", { p_entry: entryId, p_time: iso });
  if (error) go(to, { error: error.message });
  revalidatePath("/now");
  go(to, { msg: "Clocked out." });
}

/** Manager/owner: an employee's big time edit looks fine, or undo it. */
export async function reviewTimeEdit(form: FormData) {
  await requireProfile("manager");
  const entryId = str(form, "entry_id");
  const undo = str(form, "decision") === "undo";
  const to = back(form, "/now");
  if (!UUID.test(entryId)) go(to, { error: "Something went wrong." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_time_edit", { p_entry: entryId, p_undo: undo });
  if (error) go(to, { error: error.message });
  revalidatePath("/now");
  go(to, { msg: undo ? "Change undone." : "Marked as seen." });
}
