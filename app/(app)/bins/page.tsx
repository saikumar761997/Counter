import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { listBins } from "@/lib/bins";
import { formatCents } from "@/lib/money";
import { hasRoleAtLeast } from "@/lib/roles";
import { Notice } from "@/components/ui/Notice";
import { StorePicker, pickStore } from "@/components/StorePicker";
import { addBins, markPackEmpty, setBinActive } from "./actions";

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

  return (
    <>
      <h1 className="font-heading text-2xl font-bold">Scratch bins · {store.name}</h1>
      <StorePicker stores={stores} current={store.id} basePath="/bins" />
      <Notice msg={msg} error={error} />

      <ul className="flex flex-col gap-2">
        {bins.map((b) => (
          <li key={b.id} className={`rounded-xl border-2 border-line p-3 ${b.active ? "" : "opacity-50"}`}>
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
                    <p className="text-muted">{b.active ? "Empty (no active pack)" : "Turned off"}</p>
                  )}
                </div>
              </div>
              {b.active && (
                <Link href={`/bins/${b.id}/activate`} className="btn-ghost shrink-0 border-2 border-accent">
                  New pack
                </Link>
              )}
            </div>
            {canManage && (
              <div className="mt-2 flex gap-2 border-t border-line pt-2 text-sm">
                {b.pack && (
                  <form action={markPackEmpty}>
                    <input type="hidden" name="bin_id" value={b.id} />
                    <button className="btn-ghost text-muted">Mark empty</button>
                  </form>
                )}
                <form action={setBinActive}>
                  <input type="hidden" name="bin_id" value={b.id} />
                  <input type="hidden" name="active" value={b.active ? "false" : "true"} />
                  <button className="btn-ghost text-muted">{b.active ? "Turn bin off" : "Turn bin on"}</button>
                </form>
              </div>
            )}
          </li>
        ))}
        {bins.length === 0 && <li className="text-muted">No bins set up for this store yet.</li>}
      </ul>

      {canManage && (
        <form action={addBins} className="flex flex-col gap-2 rounded-xl border-2 border-line p-4">
          <input type="hidden" name="store_id" value={store.id} />
          <span className="font-semibold">Add bins</span>
          <div className="flex items-center gap-2">
            <input name="from" className="field w-24" inputMode="numeric" placeholder="1" />
            <span>to</span>
            <input name="to" className="field w-24" inputMode="numeric" placeholder="40" />
            <button className="btn-secondary flex-1">Add</button>
          </div>
        </form>
      )}
    </>
  );
}
