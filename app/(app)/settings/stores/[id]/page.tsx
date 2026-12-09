import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds } from "@/lib/data";
import { Notice, type SP } from "@/components/ui/Notice";
import { StoreForm } from "../StoreForm";

export default async function StoreEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SP;
}) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const { msg, error } = await searchParams;
  const managed = await listManagedStoreIds(me.id, me.role);
  const store = await getStore(id);
  if (!store || !managed.has(store.id)) notFound();

  return (
    <>
      <Link href="/settings/stores" className="text-sm font-semibold text-muted">← Stores</Link>
      <h1 className="font-heading text-[28px] leading-tight font-bold">{store.name}</h1>
      <Notice msg={msg} error={error} />
      <StoreForm store={store} />
    </>
  );
}
