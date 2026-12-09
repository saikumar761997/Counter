import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { hasRoleAtLeast } from "@/lib/roles";

export default async function StoresPage() {
  const me = await requireProfile("manager");
  const managed = await listManagedStoreIds(me.id, me.role);
  const stores = (await listStores()).filter((s) => managed.has(s.id));
  return (
    <>
      <h1 className="font-heading text-[28px] font-bold">Stores</h1>
      <ul className="flex flex-col gap-2">
        {stores.map((s) => (
          <li key={s.id}>
            <Link
              href={`/stores/${s.id}`}
              className={`flex min-h-14 select-none items-center justify-between card px-4 active:bg-canvas ${s.active ? "" : "opacity-50"}`}
            >
              <span>
                <span className="font-semibold">
                  {s.number ? `#${s.number} ` : ""}
                  {s.name}
                </span>
                <span className="block text-sm text-muted">{s.lat == null ? "No location set" : `Clock-in radius ${s.geofence_m} m`}</span>
              </span>
              <ChevronRight size={18} className="text-faint" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <Link href="/bins" className="btn-secondary">Scratch bins</Link>
        {hasRoleAtLeast(me.role, "owner") && <Link href="/settings/stores" className="btn-secondary">Add or edit stores</Link>}
      </div>
    </>
  );
}
