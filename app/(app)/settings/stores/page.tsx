import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { formatCents } from "@/lib/money";
import { Notice, type SP } from "@/components/ui/Notice";
import { StoreForm } from "./StoreForm";

export default async function StoresPage({ searchParams }: { searchParams: SP }) {
  const me = await requireProfile("manager");
  const { msg, error } = await searchParams;
  const managed = await listManagedStoreIds(me.id, me.role);
  const stores = (await listStores()).filter((s) => managed.has(s.id));

  return (
    <>
      <Link href="/settings" className="text-sm text-accent">← Settings</Link>
      <h1 className="font-heading text-2xl font-bold">Stores</h1>
      <Notice msg={msg} error={error} />
      <ul className="flex flex-col gap-2">
        {stores.map((s) => (
          <li key={s.id}>
            <Link href={`/settings/stores/${s.id}`} className="flex min-h-14 items-center justify-between rounded-xl border-2 border-line px-4">
              <span className="font-semibold">
                {s.number ? `#${s.number} ` : ""}
                {s.name}
              </span>
              <span className="text-sm text-muted">
                ±{formatCents(s.tolerance_cents)} · {s.lat === null ? "no location" : `${s.geofence_m} m`}
              </span>
            </Link>
          </li>
        ))}
        {stores.length === 0 && <li className="text-muted">No stores yet.</li>}
      </ul>
      {me.role === "owner" && (
        <details className="rounded-xl border-2 border-line p-4">
          <summary className="min-h-11 cursor-pointer font-semibold text-accent">+ Add a store</summary>
          <div className="pt-4">
            <StoreForm />
          </div>
        </details>
      )}
    </>
  );
}
