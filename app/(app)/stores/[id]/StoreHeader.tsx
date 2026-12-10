import Link from "next/link";
import type { Store } from "@/lib/data";
import { shortStoreName } from "@/lib/store-colors";

/** Back link + store name for a store's sub-pages. */
export function StoreHeader({ store, color, title }: { store: Store; color: string; title: string }) {
  return (
    <div className="-mt-2">
      <Link href={`/stores/${store.id}`} className="flex items-center gap-1.5 text-sm font-semibold text-muted">
        ‹ <span className="size-2 rounded-full" style={{ background: color }} /> {shortStoreName(store.name)}
      </Link>
      <h1 className="mt-1 font-heading text-[28px] leading-tight font-extrabold tracking-[-0.02em]">{title}</h1>
    </div>
  );
}
