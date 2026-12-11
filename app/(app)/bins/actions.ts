"use server";
import { hasRoleAtLeast } from "@/lib/roles";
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
  // Anyone on staff can put in a new pack (Sai, 2026-12-11): packs sell out at night with only cashiers on.
  const me = await requireProfile();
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
  // Tickets are numbered down to 000: a full pack of 100 starts at 99.
  if (!start || start < 1 || start > size - 1) {
    return { error: `Starting ticket must be between 1 and ${size - 1} (a full pack of ${size} starts at ${size - 1}).` };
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
  // The bin now carries this game: the next New pack starts from it.
  await supabase.from("bins").update({ game_name: game, price_cents: price * 100 }).eq("id", binId);
  // Scanned on activation: remember the barcode so later scans find this bin by themselves.
  const packNo = str(form, "pack_no");
  const gameNo = str(form, "game_no");
  if (packNo && gameNo) {
    const fresh = await getBin(binId);
    if (fresh?.pack) await supabase.rpc("set_pack_code", { p_pack: fresh.pack.id, p_game_no: gameNo, p_pack_no: packNo });
  }

  revalidatePath("/bins");
  if (closeId) back(`/close/${closeId}/bins`, { msg: `Bin ${bin.bin_no}: new pack activated. Enter its number now.` });
  back(hasRoleAtLeast(me.role, "shift_lead") ? `/bins?store=${bin.store_id}` : "/", { msg: `Bin ${bin.bin_no}: new pack activated.` });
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
  // Adding a number that was removed earlier brings that bin back.
  await supabase.from("bins").update({ active: true }).eq("store_id", storeId).eq("active", false).gte("bin_no", from).lte("bin_no", to);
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

/** What we know about a game number from earlier packs (name, price, size), so it's typed only once. */
export async function findGame(gameNo: string): Promise<{ name: string; price: number; size: number } | null> {
  await requireProfile();
  if (!/^\d{3,5}$/.test(gameNo)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("packs")
    .select("game_name, price_cents, pack_size")
    .eq("game_no", gameNo)
    .order("activated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? { name: data.game_name as string, price: (data.price_cents as number) / 100, size: data.pack_size as number } : null;
}

/** First scan of a ticket in its bin: save the pack's barcode. */
export async function rememberPackCode(packId: string, gameNo: string, packNo: string): Promise<"saved" | "same" | "other_game" | "error"> {
  await requireProfile();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_pack_code", { p_pack: packId, p_game_no: gameNo, p_pack_no: packNo });
  return error ? "error" : (data as "saved" | "same" | "other_game");
}

/** Fix a pack's game name or price (shift lead and up). Logged in the change log. */
export async function fixPack(packId: string, gameName: string, price: number): Promise<{ error: string | null }> {
  await requireProfile("shift_lead");
  const supabase = await createClient();
  const { error } = await supabase.rpc("fix_pack", { p_pack: packId, p_game_name: gameName, p_price_cents: Math.round(price * 100) });
  if (error) return { error: error.message };
  revalidatePath("/bins");
  return { error: null };
}

/** Change a bin's number (manager and up). Past closes keep the number they were counted under. */
export async function renumberBin(binId: string, binNo: number): Promise<{ error: string | null }> {
  await requireProfile("manager");
  if (!Number.isInteger(binNo) || binNo < 1 || binNo > 200) return { error: "Use a bin number from 1 to 200." };
  const bin = await getBin(binId);
  if (!bin) return { error: "Bin not found." };
  if (bin.bin_no === binNo) return { error: null };
  const supabase = await createClient();
  const { data: taken } = await supabase.from("bins").select("id, active").eq("store_id", bin.store_id).eq("bin_no", binNo).maybeSingle();
  if (taken) {
    return {
      error: taken.active
        ? `Bin ${binNo} already exists in this store.`
        : `Bin ${binNo} was removed earlier. Bring it back from "Removed bins" instead.`,
    };
  }
  const { error } = await supabase.from("bins").update({ bin_no: binNo }).eq("id", binId);
  if (error) return { error: "Couldn't change the number. Try again." };
  revalidatePath("/bins");
  return { error: null };
}

/** Remove a bin from the store (or bring it back). History stays; removed bins skip the close. */
export async function setBinRemoved(binId: string, removed: boolean): Promise<{ error: string | null }> {
  await requireProfile("manager");
  const supabase = await createClient();
  const { error } = await supabase.from("bins").update({ active: !removed }).eq("id", binId);
  if (error) return { error: "Couldn't save. Try again." };
  revalidatePath("/bins");
  return { error: null };
}

/** Set the game a bin carries before any pack is started (manager and up). */
export async function setBinGame(binId: string, gameName: string, price: number): Promise<{ error: string | null }> {
  await requireProfile("manager");
  const name = gameName.trim();
  if (!name) return { error: "Type the game name." };
  if (!price || price < 1 || price > 100) return { error: "Pick the ticket price." };
  const supabase = await createClient();
  const { error } = await supabase.from("bins").update({ game_name: name.slice(0, 80), price_cents: Math.round(price * 100) }).eq("id", binId);
  if (error) return { error: "Couldn't save. Try again." };
  revalidatePath("/bins");
  return { error: null };
}
