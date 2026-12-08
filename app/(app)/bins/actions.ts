"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getBin } from "@/lib/bins";

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function int(form: FormData, key: string): number | null {
  const v = str(form, key);
  return /^\d+$/.test(v) ? Number(v) : null;
}
function back(path: string, params: Record<string, string>): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(params).toString()}`);
}

export type ActivateState = { error: string | null };

export async function activatePack(_prev: ActivateState, form: FormData): Promise<ActivateState> {
  await requireProfile("shift_lead");
  const binId = str(form, "bin_id");
  const closeId = str(form, "close_id");
  const bin = await getBin(binId);
  if (!bin) return { error: "Bin not found." };

  const price = int(form, "price");
  const size = int(form, "pack_size");
  const start = int(form, "start_ticket");
  const game = str(form, "game_name");
  if (!game) return { error: "Enter the game name." };
  if (!price) return { error: "Pick the ticket price." };
  if (!size || size < 1) return { error: "Enter the pack size (tickets in the pack)." };
  if (!start || start < 1 || start > size) {
    return { error: `Starting ticket must be between 1 and ${size}.` };
  }
  const oldFinished = bin.pack ? str(form, "old_pack") !== "removed" : true;

  const supabase = await createClient();
  const { error } = await supabase.rpc("activate_pack", {
    p_bin: binId,
    p_game_name: game,
    p_price_cents: price * 100,
    p_pack_size: size,
    p_start_ticket: start,
    p_old_pack_finished: oldFinished,
    p_game_no: str(form, "game_no") || null,
    p_close_id: closeId || null,
  });
  if (error) return { error: error.message };

  revalidatePath("/bins");
  if (closeId) back(`/close/${closeId}/bins`, { msg: `Bin ${bin.bin_no}: new pack activated. Enter its number now.` });
  back(`/bins?store=${bin.store_id}`, { msg: `Bin ${bin.bin_no}: new pack activated.` });
}

export async function addBins(form: FormData) {
  const me = await requireProfile("manager");
  const storeId = str(form, "store_id");
  const from = int(form, "from");
  const to = int(form, "to") ?? from;
  const path = `/bins?store=${storeId}`;
  if (!from || !to || from > to || to > 200) back(path, { error: "Enter bin numbers like 1 to 40." });

  const supabase = await createClient();
  const rows = [];
  for (let n = from; n <= to; n++) rows.push({ org_id: me.org_id, store_id: storeId, bin_no: n });
  const { error } = await supabase.from("bins").upsert(rows, { onConflict: "store_id,bin_no", ignoreDuplicates: true });
  if (error) back(path, { error: "Couldn't add bins. " + error.message });
  revalidatePath("/bins");
  back(path, { msg: from === to ? `Added bin ${from}.` : `Added bins ${from}–${to}.` });
}

export async function setBinActive(form: FormData) {
  await requireProfile("manager");
  const binId = str(form, "bin_id");
  const active = str(form, "active") === "true";
  const bin = await getBin(binId);
  if (!bin) back("/bins", { error: "Bin not found." });
  const supabase = await createClient();
  const { error } = await supabase.from("bins").update({ active }).eq("id", binId);
  const path = `/bins?store=${bin.store_id}`;
  if (error) back(path, { error: error.message });
  revalidatePath("/bins");
  back(path, { msg: `Bin ${bin.bin_no} turned ${active ? "on" : "off"}.` });
}

export async function markPackEmpty(form: FormData) {
  // Manager correction: pack sold out / pulled with no replacement. The bin becomes empty
  // and is skipped in the math until a new pack is activated.
  await requireProfile("manager");
  const binId = str(form, "bin_id");
  const bin = await getBin(binId);
  if (!bin?.pack) back("/bins", { error: "That bin has no active pack." });
  const supabase = await createClient();
  const { error } = await supabase
    .from("packs")
    .update({ status: "finished", finished_at: new Date().toISOString() })
    .eq("id", bin.pack.id);
  const path = `/bins?store=${bin.store_id}`;
  if (error) back(path, { error: error.message });
  revalidatePath("/bins");
  back(path, { msg: `Bin ${bin.bin_no} is now empty.` });
}
