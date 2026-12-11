"use server";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buildCloseInput, getBinHistory, getCloseBundle, NAV_STEPS, STEPS, type Step } from "@/lib/close-data";
import { computeClose } from "@/lib/close-math";
import { getClosingChecklist } from "@/lib/checklist";
import { checklistCheck } from "@/lib/checklist-check";
import { missingParts } from "@/lib/close-readiness";
import { getStore } from "@/lib/data";
import { formatCents, parseDollars } from "@/lib/money";
import { CHANGE_SAFE, DEFAULT_UNITS } from "@/lib/change-safe";
import { hasRoleAtLeast } from "@/lib/roles";

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function go(path: string, params?: Record<string, string>): never {
  redirect(params ? `${path}?${new URLSearchParams(params).toString()}` : path);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Start (or join) the store's close. The id comes from the page, so a double tap reuses it. */
export async function startClose(form: FormData) {
  await requireProfile();
  const storeId = str(form, "store_id");
  const clientId = str(form, "close_id");
  if (!UUID.test(clientId) || !UUID.test(storeId)) go("/", { error: "Something went wrong. Try again." });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_close", { p_store: storeId, p_close_id: clientId });
  if (error) go("/", { error: error.message });
  const id = data as string;
  const { data: row } = await supabase.from("closes").select("current_step, status").eq("id", id).single();
  if (row?.status !== "submitted" && (!row?.current_step || row.current_step === "pos")) {
    // Till report step is off: a started close begins at the bins (and shows as "Closing" to the owner).
    await supabase.from("closes").update({ current_step: "bins", updated_at: new Date().toISOString() }).eq("id", id);
  }
  const step = row?.status === "submitted" ? "review" : row?.current_step && row.current_step !== "pos" ? row.current_step : "bins";
  go(`/close/${id}/${step}`);
}

/** Error messages, plus the name of the first field that's wrong (to scroll to it). */
type Errors = string[] & { field?: string };
function fail(errors: Errors, msg: string, field?: string) {
  errors.push(msg);
  if (field && !errors.field) errors.field = field;
}

function money(form: FormData, key: string, label: string, errors: Errors, required: boolean): number | null {
  const raw = str(form, key);
  if (raw === "") {
    if (required) fail(errors, `Enter ${label}.`, key);
    return null;
  }
  const cents = parseDollars(raw);
  if (cents === null || cents < 0) {
    fail(errors, `${label[0].toUpperCase()}${label.slice(1)} should be a dollar amount like 218.00.`, key);
    return null;
  }
  return cents;
}

function count(raw: string, label: string, errors: Errors, field?: string): number | null {
  if (raw === "") return null;
  if (!/^\d+$/.test(raw)) {
    fail(errors, `${label} should be a whole number.`, field);
    return null;
  }
  return Number(raw);
}

/** Save the current step to the server draft, then move back or forward. */
export async function saveStep(form: FormData) {
  const me = await requireProfile();
  const closeId = str(form, "close_id");
  const step = str(form, "step") as Step;
  const rawDir = str(form, "dir");
  const activateBin = rawDir.startsWith("activate:") ? rawDir.slice(9) : null;
  const stay = rawDir === "stay";
  const dir = rawDir === "back" || activateBin ? "back" : "next";
  const strict = rawDir === "next";
  if (!STEPS.includes(step)) go("/");
  const idx = NAV_STEPS.indexOf(step === "photos" ? "checklist" : step);
  const here = `/close/${closeId}/${step}`;
  const exit = rawDir === "exit";
  const target = NAV_STEPS[Math.max(0, Math.min(NAV_STEPS.length - 1, idx + (dir === "next" ? 1 : -1)))];

  const supabase = await createClient();
  const bundle = await getCloseBundle(closeId);
  if (!bundle) go("/", { error: "Close not found." });
  const editing = bundle.close.status === "submitted";
  if (editing && !hasRoleAtLeast(me.role, "manager")) go(`/close/${closeId}/review`);

  const errors: Errors = [];
  const bad = () => go(here, { error: errors.join(" "), ...(errors.field ? { field: errors.field } : {}) });

  if (step === "pos") {
    const patch = {
      pos_scratch_cents: money(form, "pos_scratch", "scratch lottery sales", errors, strict),
      pos_online_cents: money(form, "pos_online", "online lotto sales", errors, strict),
      pos_payouts_cents: money(form, "pos_payouts", "lottery payouts", errors, strict),
      pos_cash_sales_cents: money(form, "pos_cash_sales", "cash sales", errors, strict),
      begin_till_cents: money(form, "begin_till", "beginning till", errors, strict),
      terminal_online_cents: money(form, "terminal_online", "terminal online sales", errors, false),
      terminal_payouts_cents: money(form, "terminal_payouts", "terminal cashes", errors, false),
    };
    if (errors.length && strict) bad();
    const { error } = await supabase.from("closes").update(patch).eq("id", closeId);
    if (error) go(here, { error: error.message });
  }

  if (step === "bins") {
    for (const b of bundle.bins) {
      const raw = str(form, `now_${b.bin_id}`);
      const finished = form.get(`finished_${b.bin_id}`) === "on";
      // Untouched on this phone: keep what's saved (someone else may have counted it meanwhile).
      const was = form.get(`was_${b.bin_id}`);
      if (was !== null && String(was) === (finished ? "done" : raw)) continue;
      const now = count(raw, `Bin ${b.bin_no}`, errors, `now_${b.bin_id}`);
      if (now !== b.now_ticket || finished !== b.pack_finished) {
        const { error } = await supabase
          .from("close_bin_counts")
          .update({ now_ticket: finished ? null : now, pack_finished: finished, updated_at: new Date().toISOString() })
          .eq("close_id", closeId)
          .eq("bin_id", b.bin_id);
        if (error) errors.push(`Bin ${b.bin_no}: ${error.message}`);
      }
    }
    if (errors.length && strict) bad();
  }

  if (step === "cash") {
    const times = form.getAll("drop_time").map(String);
    const amounts = form.getAll("drop_amount").map(String);
    const drops: { drop_time: string | null; amount_cents: number }[] = [];
    amounts.forEach((raw, i) => {
      const a = raw.trim();
      if (a === "") return;
      const cents = parseDollars(a);
      if (cents === null || cents <= 0) {
        fail(errors, `Safe drop ${i + 1} should be a dollar amount.`, "drop_amount");
        return;
      }
      const t = times[i]?.trim() || "";
      if (!/^\d{2}:\d{2}$/.test(t)) fail(errors, `Add the time of safe drop ${i + 1} (tap Now).`, "drop_time");
      drops.push({ drop_time: t || null, amount_cents: cents });
    });
    const counted = money(form, "counted_drawer", "the cash counted in the drawer", errors, strict);
    // Change safe: counts of rolls/bundles, valued with the store's sizes.
    const store = await getStore(bundle.close.store_id);
    const units = store?.change_safe_units ?? DEFAULT_UNITS;
    const counts: Record<string, number> = {};
    const changeSafe: Record<string, number> = {};
    for (const d of CHANGE_SAFE) {
      const v = count(str(form, `cs_${d.key}`), `Change safe ${d.label}`, errors, `cs_${d.key}`);
      if (v !== null) {
        counts[d.key] = v;
        changeSafe[d.key] = v * (units[d.key] ?? DEFAULT_UNITS[d.key]);
      }
    }
    if (errors.length && strict) bad();

    const { error: delErr } = await supabase.from("safe_drops").delete().eq("close_id", closeId);
    if (delErr) go(here, { error: delErr.message });
    if (drops.length) {
      const { error } = await supabase
        .from("safe_drops")
        .insert(drops.map((d) => ({ ...d, close_id: closeId, org_id: bundle.close.org_id })));
      if (error) go(here, { error: error.message });
    }
    const { error } = await supabase
      .from("closes")
      .update({ counted_drawer_cents: counted, change_safe: changeSafe, change_safe_counts: counts })
      .eq("id", closeId);
    if (error) go(here, { error: error.message });
  }

  if (step === "cartons") {
    for (const c of bundle.cartons) {
      const counted = count(str(form, `remaining_${c.brand_id}`), `${c.brand_name} on the shelf`, errors, `remaining_${c.brand_id}`);
      const soldRaw = count(str(form, `sold_${c.brand_id}`), `${c.brand_name} sold`, errors, `sold_${c.brand_id}`);
      // Like the paper sheet: last close minus sold today. A typed shelf count (first time or recount) wins.
      let remaining = counted;
      let sold = soldRaw;
      if (remaining === null && c.previous_count !== null) {
        sold = soldRaw ?? 0;
        remaining = c.previous_count - sold;
        if (remaining < 0) {
          fail(errors, `${c.brand_name}: sold is more than the last close had (${c.previous_count}). Check it, or count the shelf.`, `sold_${c.brand_id}`);
          remaining = null;
        }
      }
      if (strict && remaining === null && !errors.length) fail(errors, `Count the ${c.brand_name} cartons on the shelf.`, `remaining_${c.brand_id}`);
      const { error } = await supabase
        .from("close_carton_counts")
        .update({ remaining, sold })
        .eq("close_id", closeId)
        .eq("brand_id", c.brand_id);
      if (error) errors.push(error.message);
    }
    if (errors.length && strict) bad();
  }

  if (step === "checklist") {
    const { tasks, done } = await getClosingChecklist(closeId, bundle.close.store_id);
    const known = new Set(tasks.map((t) => t.id));
    const posted = form.getAll("task").map(String).filter((id) => known.has(id));
    const add = posted.filter((id) => form.get(`done_${id}`) === "on" && !done.has(id));
    const remove = posted.filter((id) => form.get(`done_${id}`) !== "on" && done.has(id));
    if (add.length) {
      const label = new Map(tasks.map((t) => [t.id, t.label]));
      const { error } = await supabase.from("checklist_ticks").insert(
        add.map((id) => ({
          org_id: bundle.close.org_id,
          store_id: bundle.close.store_id,
          task_id: id,
          kind: "closing",
          label: label.get(id)!,
          user_id: me.id,
          close_id: closeId,
        })),
      );
      if (error && error.code !== "23505") go(here, { error: "Couldn't save the checklist. Try again." });
    }
    if (remove.length) {
      await supabase.from("checklist_ticks").delete().eq("close_id", closeId).in("task_id", remove);
    }
  }

  // photos: uploaded from the browser as they're taken; nothing to save here.

  if (activateBin && UUID.test(activateBin)) go(`/bins/${activateBin}/activate`, { close: closeId });
  if (stay) go(here, { msg: "Saved." });
  if (exit) go("/", { msg: "Close saved. Pick up where you left off any time." });

  if (editing) go(`/close/${closeId}/${target}`, { edit: "1" });
  await supabase.from("closes").update({ current_step: target, updated_at: new Date().toISOString() }).eq("id", closeId);
  go(`/close/${closeId}/${target}`);
}

/** Submit (or a manager's re-save). Idempotent: a double tap returns the same close. */
export async function submitClose(form: FormData) {
  await requireProfile();
  const closeId = str(form, "close_id");
  // Unbalanced closes need a reason: a tapped chip, a typed note, or both.
  const note = [str(form, "reason"), str(form, "note")].filter(Boolean).join(" · ");
  const resave = str(form, "resave") === "1";
  const review = `/close/${closeId}/review`;

  const bundle = await getCloseBundle(closeId);
  if (!bundle) go("/", { error: "Close not found." });
  if (bundle.close.status === "submitted" && !resave) go(review);
  const store = await getStore(bundle.close.store_id);
  if (!store) go("/", { error: "Store not found." });
  const missing = missingParts(bundle.close, bundle.cartons);
  if (missing.length) {
    const err = { error: `Not finished. Fill in: ${missing.map((m) => m.label).join(", ")}.` };
    go(review, resave ? { edit: "1", ...err } : err);
  }

  const history = await getBinHistory(store.id, closeId);
  const result = computeClose(buildCloseInput(bundle, store.tolerance_cents, history));
  const checklist = await getClosingChecklist(closeId, store.id);
  const clCheck = checklistCheck(checklist.tasks, checklist.done);
  if (clCheck) result.checks.push(clCheck);
  const byNo = new Map(result.bins.map((b) => [b.binNo, b]));
  if (!result.balanced && !note && !resave) go(review, { error: "Tap a reason (or write a quick note) first, then submit." });

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_close", {
    p_close: closeId,
    p_bins: bundle.bins.map((b) => ({
      bin_id: b.bin_id,
      sold: byNo.get(b.bin_no)?.sold ?? 0,
      amount_cents: byNo.get(b.bin_no)?.amountCents ?? 0,
    })),
    p_result: {
      counted_scratch_cents: result.countedScratchCents,
      lottery_over_short_cents: result.hasPos ? result.lotteryOverShortCents : null,
      cash_over_short_cents: result.hasPos ? result.cashOverShortCents : null,
      expected_drawer_cents: result.expectedDrawerCents,
      safe_drops_total_cents: result.safeDropsTotalCents,
      balanced: result.balanced,
      headline: result.headline,
      recheck_bins: result.recheckBins,
      checks: result.checks,
    },
    p_flags: result.flags.map((f) => ({ kind: f.kind, severity: f.severity, message: f.message, bin_no: f.binNo ?? "" })),
    p_note: note || null,
    p_resave: resave,
  });
  if (error) go(review, resave ? { edit: "1", error: error.message } : { error: error.message });
  go(review, { msg: resave ? "Changes saved. Every change is in the change log." : "submitted" });
}

/** A safe drop logged any time during the shift, from Home. It lands in the store's open close. */
export async function addSafeDrop(form: FormData) {
  const me = await requireProfile();
  const storeId = str(form, "store_id");
  const raw = str(form, "amount");
  if (!UUID.test(storeId)) go("/", { error: "Something went wrong. Try again." });
  const cents = parseDollars(raw);
  if (cents === null || cents <= 0) go("/", { error: "Type the drop amount, like 200.00." });
  const supabase = await createClient();
  const { data: closeId, error } = await supabase.rpc("start_close", { p_store: storeId, p_close_id: crypto.randomUUID() });
  if (error) go("/", { error: error.message });
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const { error: insErr } = await supabase
    .from("safe_drops")
    .insert({ close_id: closeId as string, org_id: me.org_id, drop_time: time, amount_cents: cents });
  if (insErr) go("/", { error: "Couldn't save the drop. Try again." });
  go("/", { msg: `Safe drop of ${formatCents(cents)} saved. It's already in tonight's close.` });
}
