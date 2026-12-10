import "server-only";
import { createClient } from "./supabase/server";
import type { BinInput, CloseInput } from "./close-math";

export type CloseRow = {
  id: string;
  org_id: string;
  store_id: string;
  business_date: string;
  shift_started_at: string;
  status: "draft" | "submitted";
  current_step: string;
  updated_at: string;
  pos_scratch_cents: number | null;
  pos_online_cents: number | null;
  pos_payouts_cents: number | null;
  pos_cash_sales_cents: number | null;
  begin_till_cents: number | null;
  terminal_online_cents: number | null;
  terminal_payouts_cents: number | null;
  counted_drawer_cents: number | null;
  change_safe: Record<string, number>;
  change_safe_counts: Record<string, number>;
  note: string | null;
  started_by: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  balanced: boolean | null;
  lottery_over_short_cents: number | null;
  cash_over_short_cents: number | null;
  counted_scratch_cents: number | null;
  result: StoredResult | null;
};

export type StoredResult = {
  headline: string;
  balanced: boolean;
  checks: { key: string; label: string; status: "ok" | "flag" | "info"; detail: string }[];
  recheck_bins: number[];
  expected_drawer_cents: number;
  counted_scratch_cents: number;
};

type PackLite = {
  id: string;
  bin_id: string;
  game_name: string;
  game_no: string | null;
  pack_no: string | null;
  price_cents: number;
  pack_size: number;
  start_ticket: number;
  status: "active" | "finished" | "removed";
  activated_at: string;
};

export type CloseBin = {
  bin_id: string;
  bin_no: number;
  /** Pack in the bin when the shift started. */
  startPack: PackLite | null;
  price_cents: number | null;
  last_ticket: number | null;
  now_ticket: number | null;
  pack_finished: boolean;
  /** Pack activated during this shift, if any. */
  newPack: PackLite | null;
};

export type SafeDropRow = { id: string; drop_time: string | null; amount_cents: number };
export type CartonCountRow = {
  brand_id: string;
  brand_name: string;
  previous_count: number | null;
  remaining: number | null;
  sold: number | null;
};
export type PhotoRow = { id: string; storage_path: string; kind: string; created_at: string };

export type CloseBundle = {
  close: CloseRow;
  bins: CloseBin[];
  drops: SafeDropRow[];
  cartons: CartonCountRow[];
  photos: PhotoRow[];
};

const CLOSE_COLS =
  "id, org_id, store_id, business_date, shift_started_at, status, current_step, pos_scratch_cents, pos_online_cents, pos_payouts_cents, pos_cash_sales_cents, begin_till_cents, terminal_online_cents, terminal_payouts_cents, counted_drawer_cents, change_safe, change_safe_counts, note, started_by, submitted_by, submitted_at, balanced, lottery_over_short_cents, cash_over_short_cents, counted_scratch_cents, result, updated_at";

export async function getCloseRow(id: string): Promise<CloseRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("closes").select(CLOSE_COLS).eq("id", id).maybeSingle();
  return (data as CloseRow) ?? null;
}

export async function getDraftForStore(storeId: string): Promise<{ id: string; current_step: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("closes")
    .select("id, current_step")
    .eq("store_id", storeId)
    .eq("status", "draft")
    .maybeSingle();
  return data ?? null;
}

export async function getCloseBundle(id: string): Promise<CloseBundle | null> {
  const supabase = await createClient();
  const close = await getCloseRow(id);
  if (!close) return null;

  const [counts, packs, drops, cartons, photos] = await Promise.all([
    supabase
      .from("close_bin_counts")
      .select("bin_id, bin_no, pack_id, price_cents, last_ticket, now_ticket, pack_finished")
      .eq("close_id", id)
      .order("bin_no"),
    supabase
      .from("packs")
      .select("id, bin_id, game_name, game_no, pack_no, price_cents, pack_size, start_ticket, status, activated_at")
      .eq("store_id", close.store_id)
      .or(`status.eq.active,activated_at.gt."${close.shift_started_at}",finished_at.gt."${close.shift_started_at}"`),
    supabase.from("safe_drops").select("id, drop_time, amount_cents").eq("close_id", id).order("created_at"),
    supabase
      .from("close_carton_counts")
      .select("brand_id, brand_name, previous_count, remaining, sold")
      .eq("close_id", id)
      .order("brand_name"),
    supabase.from("close_photos").select("id, storage_path, kind, created_at").eq("close_id", id).order("created_at"),
  ]);
  if (counts.error) throw counts.error;

  const packById = new Map<string, PackLite>();
  for (const p of (packs.data ?? []) as PackLite[]) packById.set(p.id, p);
  const shiftStart = new Date(close.shift_started_at).getTime();

  const bins: CloseBin[] = (counts.data ?? []).map((c) => {
    const startPack = c.pack_id ? (packById.get(c.pack_id as string) ?? null) : null;
    // Latest pack activated in this bin after the shift started = this shift's new pack.
    const newPack =
      [...packById.values()]
        .filter(
          (p) =>
            p.bin_id === c.bin_id &&
            p.id !== c.pack_id &&
            p.status === "active" &&
            new Date(p.activated_at).getTime() > shiftStart,
        )
        .sort((a, b) => b.activated_at.localeCompare(a.activated_at))[0] ?? null;
    return {
      bin_id: c.bin_id as string,
      bin_no: c.bin_no as number,
      startPack,
      price_cents: c.price_cents as number | null,
      last_ticket: c.last_ticket as number | null,
      now_ticket: c.now_ticket as number | null,
      pack_finished: c.pack_finished as boolean,
      newPack,
    };
  });

  return {
    close,
    bins,
    drops: (drops.data ?? []) as SafeDropRow[],
    cartons: (cartons.data ?? []) as CartonCountRow[],
    photos: (photos.data ?? []) as PhotoRow[],
  };
}

/** Tickets sold per bin on the last 10 submitted closes at this store. */
export async function getBinHistory(storeId: string, excludeClose?: string): Promise<Map<string, number[]>> {
  const supabase = await createClient();
  let q = supabase
    .from("closes")
    .select("id, submitted_at")
    .eq("store_id", storeId)
    .eq("status", "submitted")
    .order("submitted_at", { ascending: false })
    .limit(10);
  if (excludeClose) q = q.neq("id", excludeClose);
  const { data: recent } = await q;
  const ids = (recent ?? []).map((r) => r.id as string);
  const history = new Map<string, number[]>();
  if (!ids.length) return history;
  const order = new Map(ids.map((id, i) => [id, i]));
  const { data: rows } = await supabase
    .from("close_bin_counts")
    .select("close_id, bin_id, sold")
    .in("close_id", ids)
    .not("sold", "is", null);
  const sorted = (rows ?? []).sort((a, b) => order.get(b.close_id as string)! - order.get(a.close_id as string)!); // oldest first
  for (const r of sorted) {
    const list = history.get(r.bin_id as string) ?? [];
    list.push(r.sold as number);
    history.set(r.bin_id as string, list);
  }
  return history;
}

export function toBinInput(b: CloseBin, history?: number[]): BinInput {
  if (b.newPack) {
    return {
      binNo: b.bin_no,
      priceCents: b.price_cents ?? b.newPack.price_cents,
      lastTicket: b.last_ticket,
      nowTicket: b.now_ticket,
      activation: {
        oldPriceCents: b.price_cents ?? 0,
        oldPackFinished: b.startPack?.status === "finished",
        newPriceCents: b.newPack.price_cents,
        newStartTicket: b.newPack.start_ticket,
      },
      history,
    };
  }
  return {
    binNo: b.bin_no,
    priceCents: b.price_cents ?? 0,
    lastTicket: b.startPack ? b.last_ticket : null,
    nowTicket: b.now_ticket,
    // Toggled in the wizard, or a manager marked the pack empty during the shift.
    packFinished: b.pack_finished || b.startPack?.status === "finished",
    history,
  };
}

export function buildCloseInput(
  bundle: CloseBundle,
  toleranceCents: number,
  history: Map<string, number[]>,
): CloseInput {
  const c = bundle.close;
  return {
    toleranceCents,
    // No till report typed (the step is off): count-only close.
    pos:
      c.pos_scratch_cents === null
        ? null
        : {
            scratchSalesCents: c.pos_scratch_cents,
            onlineSalesCents: c.pos_online_cents ?? 0,
            payoutsCents: c.pos_payouts_cents ?? 0,
            cashSalesCents: c.pos_cash_sales_cents ?? 0,
            beginningTillCents: c.begin_till_cents ?? 0,
          },
    terminal: { onlineSalesCents: c.terminal_online_cents, payoutsCents: c.terminal_payouts_cents },
    bins: bundle.bins.map((b) => toBinInput(b, history.get(b.bin_id))),
    safeDrops: bundle.drops.map((d) => ({ amountCents: d.amount_cents, time: d.drop_time })),
    countedDrawerCents: c.counted_drawer_cents ?? 0,
    cartons: bundle.cartons.map((x) => ({
      brand: x.brand_name,
      previousCount: x.previous_count,
      remaining: x.remaining,
      sold: x.sold,
    })),
  };
}

export const STEPS = ["pos", "bins", "cash", "cartons", "checklist", "photos", "review"] as const;
export type Step = (typeof STEPS)[number];
/** Steps the wizard walks through. Photos live on the checklist page now; /photos redirects there. */
/** The till report step is off for now (Sai, 2026-12-10): numbers live on the printouts. */
export const NAV_STEPS: Step[] = ["bins", "cash", "cartons", "checklist", "review"];
export const NEXT_LABEL: Record<Step, string> = {
  pos: "Till report",
  bins: "Bins",
  cash: "Cash",
  cartons: "Cartons",
  checklist: "Checklist",
  photos: "Checklist",
  review: "See result",
};
export const STEP_LABEL: Record<Step, string> = {
  pos: "Till report",
  bins: "Lottery bins",
  cash: "Cash",
  cartons: "Cartons",
  checklist: "Checklist & photos",
  photos: "Checklist & photos",
  review: "Result",
};
