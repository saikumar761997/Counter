import Link from "next/link";
import { Boxes, ChevronRight, Clock, ListChecks, Package, Settings2, type LucideIcon } from "lucide-react";
import type { Store } from "@/lib/data";
import { StoreLocation } from "@/components/StoreLocation";

/** The store's settings, tucked away from the day-to-day. */
export function SetupTab({ store, isOwner }: { store: Store; isOwner: boolean }) {
  const items: [string, string, string, LucideIcon][] = [
    [`/settings/employees/shifts/setup?store=${store.id}`, "Shift times", "Opening, closing, overnight", Clock],
    ["/settings/checklists", "Opening & closing checklists", "What staff tick off each shift", ListChecks],
    [`/bins?store=${store.id}`, "Scratch bins", "Bin numbers, games and prices", Boxes],
    ["/settings/cartons", "Carton brands", "What gets counted at close", Package],
  ];
  if (isOwner) items.unshift([`/settings/stores/${store.id}`, "Store details & hours", "Name, address, opening time, alerts", Settings2]);
  return (
    <>
      <nav className="card divide-y divide-[#f2f4f7] overflow-hidden">
        {items.map(([href, label, sub, Icon]) => (
          <Link key={href} href={href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-canvas">
            <span className="grid size-9 place-items-center rounded-[11px] bg-[#f2f4f7] text-[#344054]">
              <Icon size={18} aria-hidden />
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{label}</span>
              <span className="block text-[13px] text-muted">{sub}</span>
            </span>
            <ChevronRight size={18} className="text-faint" aria-hidden />
          </Link>
        ))}
      </nav>
      <StoreLocation storeId={store.id} hasLocation={store.lat != null && store.lng != null} radius={store.geofence_m} back={`/stores/${store.id}?tab=setup`} />
    </>
  );
}
