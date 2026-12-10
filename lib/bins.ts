import "server-only";
import { createClient } from "./supabase/server";

export type Pack = {
  id: string;
  bin_id: string;
  game_name: string;
  game_no: string | null;
  price_cents: number;
  pack_size: number;
  start_ticket: number;
  last_counted_ticket: number;
  status: "active" | "finished" | "removed";
  activated_at: string;
};

export type BinRow = {
  id: string;
  store_id: string;
  bin_no: number;
  active: boolean;
  /** The game this bin carries (set up before any pack, or the last pack's game). */
  game_name: string | null;
  price_cents: number | null;
  pack: Pack | null;
};

export type CartonBrand = { id: string; store_id: string; name: string; sort_order: number; active: boolean };

const PACK_COLS =
  "id, bin_id, game_name, game_no, price_cents, pack_size, start_ticket, last_counted_ticket, status, activated_at";

/** All bins of a store with their active pack (null = empty bin). */
export async function listBins(storeId: string): Promise<BinRow[]> {
  const supabase = await createClient();
  const [{ data: bins, error }, { data: packs }] = await Promise.all([
    supabase.from("bins").select("id, store_id, bin_no, active, game_name, price_cents").eq("store_id", storeId).order("bin_no"),
    supabase.from("packs").select(PACK_COLS).eq("store_id", storeId).eq("status", "active"),
  ]);
  if (error) throw error;
  const byBin = new Map((packs ?? []).map((p) => [p.bin_id as string, p as Pack]));
  return (bins ?? []).map((b) => ({ ...(b as Omit<BinRow, "pack">), pack: byBin.get(b.id as string) ?? null }));
}

export async function getBin(binId: string): Promise<BinRow | null> {
  const supabase = await createClient();
  const { data: bin } = await supabase
    .from("bins")
    .select("id, store_id, bin_no, active, game_name, price_cents")
    .eq("id", binId)
    .maybeSingle();
  if (!bin) return null;
  const { data: pack } = await supabase
    .from("packs")
    .select(PACK_COLS)
    .eq("bin_id", binId)
    .eq("status", "active")
    .maybeSingle();
  return { ...(bin as Omit<BinRow, "pack">), pack: (pack as Pack) ?? null };
}

export async function listCartonBrands(storeId: string): Promise<CartonBrand[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("carton_brands")
    .select("id, store_id, name, sort_order, active")
    .eq("store_id", storeId)
    .order("sort_order")
    .order("name");
  return (data ?? []) as CartonBrand[];
}

export const TICKET_PRICES = [1, 2, 3, 5, 10, 20, 25, 30, 50] as const;
