import Link from "next/link";
import type { Store } from "@/lib/data";

/** Pick a store via ?store=. Server component; renders nothing if only one store. */
export function StorePicker({ stores, current, basePath }: { stores: Store[]; current: string; basePath: string }) {
  if (stores.length <= 1) return null;
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {stores.map((s) => (
        <Link
          key={s.id}
          href={`${basePath}?store=${s.id}`}
          className={`flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${s.id === current ? "bg-ink text-white" : "bg-white text-[#344054] shadow-[0_1px_2px_rgba(16,24,40,0.06)]"}`}
        >
          {s.name}
        </Link>
      ))}
    </div>
  );
}

export function pickStore(stores: Store[], wanted: string | undefined, home: string | null): Store | null {
  return (
    stores.find((s) => s.id === wanted) ??
    stores.find((s) => s.id === home) ??
    stores[0] ??
    null
  );
}
