"use server";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCloseBundle, STEPS, type Step } from "@/lib/close-data";
import { parseDollars } from "@/lib/money";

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
  const step = row?.status === "submitted" ? "review" : (row?.current_step ?? "pos");
  go(`/close/${id}/${step}`);
}

type Errors = string[];

function money(form: FormData, key: string, label: string, errors: Errors, required: boolean): number | null {
  const raw = str(form, key);
  if (raw === "") {
    if (required) errors.push(`Enter ${label}.`);
    return null;
  }
  const cents = parseDollars(raw);
  if (cents === null || cents < 0) {
    errors.push(`${label[0].toUpperCase()}${label.slice(1)} should be a dollar amount like 218.00.`);
    return null;
  }
  return cents;
}

function count(raw: string, label: string, errors: Errors): number | null {
  if (raw === "") return null;
  if (!/^\d+$/.test(raw)) {
    errors.push(`${label} should be a whole number.`);
    return null;
  }
  return Number(raw);
}

/** Save the current step to the server draft, then move back or forward. */
export async function saveStep(form: FormData) {
  await requireProfile();
  const closeId = str(form, "close_id");
  const step = str(form, "step") as Step;
  const rawDir = str(form, "dir");
  const activateBin = rawDir.startsWith("activate:") ? rawDir.slice(9) : null;
  const stay = rawDir === "stay";
  const dir = rawDir === "back" || activateBin ? "back" : "next";
  const strict = rawDir === "next";
  const idx = STEPS.indexOf(step);
  if (idx < 0) go("/");
  const here = `/close/${closeId}/${step}`;
  const target = STEPS[Math.max(0, Math.min(STEPS.length - 1, idx + (dir === "next" ? 1 : -1)))];

  const supabase = await createClient();
  const bundle = await getCloseBundle(closeId);
  if (!bundle) go("/", { error: "Close not found." });
  if (bundle.close.status !== "draft") go(`/close/${closeId}/review`);

  const errors: Errors = [];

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
    if (errors.length && strict) go(here, { error: errors.join(" ") });
    const { error } = await supabase.from("closes").update(patch).eq("id", closeId);
    if (error) go(here, { error: error.message });
  }

  if (step === "bins") {
    for (const b of bundle.bins) {
      const raw = str(form, `now_${b.bin_id}`);
      const finished = form.get(`finished_${b.bin_id}`) === "on";
      const now = count(raw, `Bin ${b.bin_no}`, errors);
      if (now !== b.now_ticket || finished !== b.pack_finished) {
        const { error } = await supabase
          .from("close_bin_counts")
          .update({ now_ticket: finished ? null : now, pack_finished: finished, updated_at: new Date().toISOString() })
          .eq("close_id", closeId)
          .eq("bin_id", b.bin_id);
        if (error) errors.push(`Bin ${b.bin_no}: ${error.message}`);
      }
    }
    if (errors.length && strict) go(here, { error: errors.join(" ") });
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
        errors.push(`Safe drop ${i + 1} should be a dollar amount.`);
        return;
      }
      drops.push({ drop_time: times[i]?.trim() || null, amount_cents: cents });
    });
    const counted = money(form, "counted_drawer", "the cash counted in the drawer", errors, strict);
    const changeSafe: Record<string, number> = {};
    for (const d of ["1c", "5c", "10c", "25c", "1", "5", "10"]) {
      const v = money(form, `cs_${d}`, `change safe ${d}`, errors, false);
      if (v !== null) changeSafe[d] = v;
    }
    if (errors.length && strict) go(here, { error: errors.join(" ") });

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
      .update({ counted_drawer_cents: counted, change_safe: changeSafe })
      .eq("id", closeId);
    if (error) go(here, { error: error.message });
  }

  if (step === "cartons") {
    for (const c of bundle.cartons) {
      const remaining = count(str(form, `remaining_${c.brand_id}`), `${c.brand_name} remaining`, errors);
      const sold = count(str(form, `sold_${c.brand_id}`), `${c.brand_name} sold`, errors);
      if (strict && remaining === null) errors.push(`Enter cartons left for ${c.brand_name}.`);
      const { error } = await supabase
        .from("close_carton_counts")
        .update({ remaining, sold })
        .eq("close_id", closeId)
        .eq("brand_id", c.brand_id);
      if (error) errors.push(error.message);
    }
    if (errors.length && strict) go(here, { error: errors.join(" ") });
  }

  // photos: uploaded from the browser as they're taken; nothing to save here.

  if (activateBin && UUID.test(activateBin)) go(`/bins/${activateBin}/activate`, { close: closeId });
  if (stay) go(here, { msg: "Saved." });

  await supabase.from("closes").update({ current_step: target, updated_at: new Date().toISOString() }).eq("id", closeId);
  go(`/close/${closeId}/${target}`);
}
