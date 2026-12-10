import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { shiftLabel } from "@/lib/pay";
import { sortStores, storeColors } from "@/lib/store-colors";
import { Notice } from "@/components/ui/Notice";
import { removeStoreShift } from "../actions";
import { ShiftForm } from "./ShiftForm";

type Row = { id: string; store_id: string; name: string; starts_at: string; ends_at: string; needed: number };

export default async function ShiftSetupPage({ searchParams }: { searchParams: Promise<{ store?: string; msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { store: only, msg, error } = await searchParams;
  const supabase = await createClient();
  const [allStores, managed, res] = await Promise.all([
    listStores(),
    listManagedStoreIds(me.id, me.role),
    supabase.from("store_shifts").select("id, store_id, name, starts_at, ends_at, needed").eq("active", true).order("sort").order("starts_at"),
  ]);
  const rows = (res.data ?? []) as Row[];
  const stores = sortStores(allStores.filter((s) => s.active && managed.has(s.id) && (!only || s.id === only)));
  const colors = storeColors(allStores);

  return (
    <>
      {only ? (
        <Link href={`/stores/${only}?tab=setup`} className="text-sm font-semibold text-muted">← Store</Link>
      ) : (
        <Link href="/settings/employees/shifts" className="text-sm font-semibold text-muted">← Schedule</Link>
      )}
      <div>
        <h1 className="font-heading text-[28px] leading-tight font-bold">Shift times</h1>
        <p className="text-muted">Each store has its own shifts. Add overnight, or more than one person, where you need it.</p>
      </div>
      <Notice msg={msg} error={error} />

      {stores.map((s) => {
        const list = rows.filter((r) => r.store_id === s.id);
        return (
          <section key={s.id} className="card overflow-hidden">
            <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-2 font-heading text-[17px] font-extrabold">
              <span className="size-2.5 rounded-full" style={{ background: colors.get(s.id)?.dot }} />
              {s.name}
            </h2>
            {list.map((r) => (
              <details key={r.id} className="border-t border-[#f2f4f7] px-4">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex-1 font-semibold">{r.name}</span>
                  {r.needed > 1 && <span className="text-[13px] text-muted">{r.needed} people</span>}
                  <span className="rounded-lg px-2 py-0.5 font-semibold tabular-nums" style={{ background: colors.get(s.id)?.bg, color: colors.get(s.id)?.fg }}>
                    {shiftLabel(r)}
                  </span>
                </summary>
                <div className="flex flex-col gap-2 pb-4">
                  <ShiftForm storeId={s.id} only={!!only} shift={{ id: r.id, name: r.name, start: r.starts_at.slice(0, 5), end: r.ends_at.slice(0, 5), needed: r.needed }} />
                  <form action={removeStoreShift}>
                    <input type="hidden" name="id" value={r.id} />
                    {only && <input type="hidden" name="only" value={s.id} />}
                    <button className="btn-ghost w-full text-warn">Remove {r.name}</button>
                  </form>
                </div>
              </details>
            ))}
            <details className="border-t border-[#f2f4f7] px-4">
              <summary className="flex min-h-12 cursor-pointer list-none items-center text-[14px] font-semibold text-accent [&::-webkit-details-marker]:hidden">
                + Add a shift
              </summary>
              <div className="pb-4">
                <ShiftForm storeId={s.id} only={!!only} />
              </div>
            </details>
          </section>
        );
      })}
      <p className="px-1 text-[13px] text-muted">An end time earlier than the start runs past midnight. Removing a shift keeps past schedules.</p>
    </>
  );
}
