import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds, listStores } from "@/lib/data";
import { storeColors } from "@/lib/store-colors";
import { Notice } from "@/components/ui/Notice";
import { WeekTab } from "../WeekTab";
import { StoreHeader } from "../StoreHeader";

function nowMs(): number {
  return Date.now();
}

export default async function StoreWeekPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ day?: string; msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const sp = await searchParams;
  const [store, managed, all] = await Promise.all([getStore(id), listManagedStoreIds(me.id, me.role), listStores()]);
  if (!store || !managed.has(id)) notFound();
  return (
    <>
      <StoreHeader store={store} color={storeColors(all).get(id)?.dot ?? "#9a9ea6"} title="Schedule" />
      <Notice msg={sp.msg} error={sp.error} />
      <WeekTab store={store} me={me} managed={managed} day={sp.day} now={new Date(nowMs())} />
    </>
  );
}
