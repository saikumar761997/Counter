import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { listBins } from "@/lib/bins";
import { formatCents } from "@/lib/money";
import { hasRoleAtLeast } from "@/lib/roles";
import { Notice } from "@/components/ui/Notice";
import { StorePicker, pickStore } from "@/components/StorePicker";
import { addBins, markPackEmpty } from "./actions";
import { BinEdit, RestoreBin } from "./BinEdit";

export default async function BinsPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile("shift_lead");
  const { store: wanted, msg, error } = await searchParams;
  const stores = (await listStores()).filter((s) => s.active);
  const store = pickStore(stores, wanted, me.home_store_id);
  if (!store) return <p className="text-muted">No stores yet.</p>;

  const [bins, managed] = await Promise.all([listBins(store.id), listManagedStoreIds(me.id, me.role)]);
  const canManage = hasRoleAtLeast(me.role, "manager") && managed.has(store.id);
  const live = bins.filter((b) => b.active);
  const removed = bins.filter((b) => !b.active);
  const nextNo = (live.length ? Math.max(...bins.map((b) => b.bin_no)) : 0) + 1;

  return (
    <>
      <h1 className="font-heading text-[28px] leading-tight font-bold">Scratch bins · {store.name}</h1>
      <StorePicker stores={stores} current={store.id} basePath="/bins" />
      <Notice msg={msg} error={error} />

      {canManage && (
        <p className="-mt-2 text-sm text-muted">Each store has its own bins. Tap Edit to change a bin&apos;s number, game or price, or to remove it.</p>
      )}
      <ul className="flex flex-col gap-2">
        {live.map((b) => (
          <li key={b.id} className="card p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-lg bg-ink font-heading text-lg font-bold text-white">
                  {b.bin_no}
                </span>
                <div>
                  {b.pack ? (
                    <>
                      <p className="font-semibold">
                        {b.pack.game_name} · {formatCents(b.pack.price_cents)}
                      </p>
                      <p className="text-sm text-muted">
                        Next ticket #{b.pack.last_counted_ticket} of {b.pack.pack_size}
                      </p>
                    </>
                  ) : (
                    b.game_name ? (
                      <>
                        <p className="font-semibold">
                          {b.game_name}
                          {b.price_cents ? ` · ${formatCents(b.price_cents)}` : ""}
                        </p>
                        <p className="text-sm text-muted">Not started yet · tap New pack and scan the top ticket</p>
                      </>
                    ) : (
                      <p className="text-muted">Empty (no active pack)</p>
                    )
                  )}
                </div>
              </div>
              <Link href={`/bins/${b.id}/activate`} className="btn-secondary min-h-11 shrink-0 px-3">
                New pack
              </Link>
            </div>
            {canManage && (
              <div className="mt-2 flex gap-2 border-t border-line pt-2 text-sm">
                {b.pack && (
                  <form action={markPackEmpty}>
                    <input type="hidden" name="bin_id" value={b.id} />
                    <button className="btn-ghost text-muted">Mark empty</button>
                  </form>
                )}
                <BinEdit
                  binId={b.id}
                  binNo={b.bin_no}
                  pack={b.pack ? { id: b.pack.id, name: b.pack.game_name, price: b.pack.price_cents / 100 } : null}
                  game={{ name: b.game_name ?? "", price: b.price_cents ? b.price_cents / 100 : 0 }}
                />
              </div>
            )}
          </li>
        ))}
        {live.length === 0 && <li className="text-muted">No bins set up for this store yet.</li>}
      </ul>

      {canManage && removed.length > 0 && (
        <details className="card p-3">
          <summary className="min-h-10 cursor-pointer font-semibold text-muted">Removed bins ({removed.length})</summary>
          <ul className="mt-1 divide-y divide-line">
            {removed.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-1.5">
                <span>Bin {b.bin_no}</span>
                <RestoreBin binId={b.id} />
              </li>
            ))}
          </ul>
        </details>
      )}

      {canManage && (
        <form action={addBins} className="flex flex-col gap-2 card p-4">
          <input type="hidden" name="store_id" value={store.id} />
          <span className="font-semibold">Add bins</span>
          <span className="-mt-1 text-sm text-muted">One bin: type the same number twice, or leave &quot;to&quot; empty.</span>
          <div className="flex items-center gap-2">
            <input name="from" className="field w-24" inputMode="numeric" placeholder={String(nextNo)} />
            <span>to</span>
            <input name="to" className="field w-24" inputMode="numeric" placeholder={String(nextNo + 4)} />
            <button className="btn-secondary flex-1">Add</button>
          </div>
        </form>
      )}
    </>
  );
}
