import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/money";
import { formatDay } from "@/lib/business-date";
import { LOW_CARTONS, almostOut, ticketsLeft } from "@/lib/now";
import { StorePicker, pickStore } from "@/components/StorePicker";

type Pack = { bin_id: string; game_name: string; price_cents: number; pack_size: number; last_counted_ticket: number };

export default async function StockPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const me = await requireProfile("manager");
  const { store: wanted } = await searchParams;
  const managed = await listManagedStoreIds(me.id, me.role);
  const stores = (await listStores()).filter((s) => s.active && managed.has(s.id));
  const store = pickStore(stores, wanted, me.home_store_id);
  if (!store) return <p className="text-muted">No stores yet.</p>;
  const supabase = await createClient();
  const [binsRes, packsRes, lastRes] = await Promise.all([
    supabase.from("bins").select("id, bin_no").eq("store_id", store.id).eq("active", true).order("bin_no"),
    supabase
      .from("packs")
      .select("bin_id, game_name, price_cents, pack_size, last_counted_ticket")
      .eq("store_id", store.id)
      .eq("status", "active"),
    supabase
      .from("closes")
      .select("id, submitted_at")
      .eq("store_id", store.id)
      .eq("status", "submitted")
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const bins = (binsRes.data ?? []) as { id: string; bin_no: number }[];
  const packs = (packsRes.data ?? []) as Pack[];
  const packByBin = new Map(packs.map((p) => [p.bin_id, p]));
  const last = lastRes.data as { id: string; submitted_at: string } | null;
  const { data: cartonRows } = last
    ? await supabase.from("close_carton_counts").select("brand_name, remaining").eq("close_id", last.id).order("brand_name")
    : { data: [] };
  const cartons = ((cartonRows ?? []) as { brand_name: string; remaining: number | null }[]).sort(
    (a, b) => (a.remaining ?? 999) - (b.remaining ?? 999),
  );
  const rows = bins
    .map((b) => ({ bin: b, pack: packByBin.get(b.id) ?? null }))
    .sort((a, b) => {
      // Empty bins first, then the packs closest to running out.
      const left = (r: typeof a) => (r.pack ? ticketsLeft(r.pack) / r.pack.pack_size : -1);
      return left(a) - left(b) || a.bin.bin_no - b.bin.bin_no;
    });
  const value = packs.reduce((sum, p) => sum + ticketsLeft(p) * p.price_cents, 0);

  return (
    <>
      <h1 className="font-heading text-[28px] font-bold">Stock</h1>
      <StorePicker stores={stores} current={store.id} basePath="/stock" />

      <div className="grid grid-cols-3 gap-2.5">
        <div className="card px-3.5 py-3">
          <p className="font-heading text-2xl font-bold">{packs.length}</p>
          <p className="text-xs font-medium text-muted">Active packs</p>
        </div>
        <div className="card px-3.5 py-3">
          <p className={`font-heading text-2xl font-bold ${packs.some(almostOut) ? "text-amber" : ""}`}>{packs.filter(almostOut).length}</p>
          <p className="text-xs font-medium text-muted">Almost out</p>
        </div>
        <div className="card px-3.5 py-3">
          <p className="font-heading text-2xl font-bold">{value >= 100_000 ? `$${(value / 100_000).toFixed(1)}k` : formatCents(value)}</p>
          <p className="text-xs font-medium text-muted">Tickets in bins</p>
        </div>
      </div>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">Scratch bins</h2>
          <Link href={`/bins?store=${store.id}`} className="text-[13px] font-semibold text-muted">Manage bins</Link>
        </div>
        <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
          {rows.map(({ bin, pack }) => {
            const left = pack ? ticketsLeft(pack) : 0;
            const low = pack ? almostOut(pack) : false;
            return (
              <li key={bin.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#f1f0ec] font-heading font-bold text-[#3d4148]">
                  {bin.bin_no}
                </span>
                <span className="min-w-0 flex-1">
                  {pack ? (
                    <>
                      <span className="flex justify-between gap-2">
                        <span className="truncate font-semibold">
                          {pack.game_name.includes("$") ? pack.game_name : `${formatCents(pack.price_cents)} · ${pack.game_name}`}
                        </span>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${low ? "text-amber" : "text-[#3d4148]"}`}>
                          {left} left
                        </span>
                      </span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#f1f0ec]">
                        <i
                          className={`block h-full rounded-full ${low ? "bg-[#f79009]" : "bg-[#12b76a]"}`}
                          style={{ width: `${Math.max(3, (left / pack.pack_size) * 100)}%` }}
                        />
                      </span>
                    </>
                  ) : (
                    <span className="font-semibold text-[#d92d20]">Empty · needs a new pack</span>
                  )}
                </span>
              </li>
            );
          })}
          {rows.length === 0 && <li className="px-4 py-4 text-muted">No scratch bins set up.</li>}
        </ul>
      </section>

      <section>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="section-title">Cartons</h2>
          <span className="text-[13px] text-muted">{last ? `Counted at ${formatDay(last.submitted_at)} close` : "No close yet"}</span>
        </div>
        <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
          {cartons.map((c) => (
            <li key={c.brand_name} className="flex items-center justify-between px-4 py-3">
              <span className="font-medium">{c.brand_name}</span>
              <span className={`font-heading font-bold tabular-nums ${c.remaining != null && c.remaining <= LOW_CARTONS ? "text-amber" : ""}`}>
                {c.remaining ?? "—"}
              </span>
            </li>
          ))}
          {cartons.length === 0 && <li className="px-4 py-4 text-muted">No carton counts yet.</li>}
        </ul>
        <p className="mt-2 text-xs text-muted">{LOW_CARTONS} or fewer cartons shows as low.</p>
      </section>
    </>
  );
}
