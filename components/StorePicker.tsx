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
          className={`flex min-h-11 shrink-0 items-center rounded-full border-2 px-4 font-semibold ${s.id === current ? "border-accent bg-accent text-white" : "border-line"}`}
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
