import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds, listStores } from "@/lib/data";
import { storeColors } from "@/lib/store-colors";
import { Notice } from "@/components/ui/Notice";
import { TeamTab } from "../TeamTab";
import { SetupTab } from "../SetupTab";
import { StoreHeader } from "../StoreHeader";

function nowMs(): number {
  return Date.now();
}

export default async function StoreTeamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const sp = await searchParams;
  const [store, managed, all] = await Promise.all([getStore(id), listManagedStoreIds(me.id, me.role), listStores()]);
  if (!store || !managed.has(id)) notFound();
  return (
    <>
      <StoreHeader store={store} color={storeColors(all).get(id)?.dot ?? "#9a9ea6"} title="Team & setup" />
      <Notice msg={sp.msg} error={sp.error} />
      <TeamTab store={store} me={me} managed={managed} now={new Date(nowMs())} />
      <section>
        <h2 className="section-title mb-2.5">Setup</h2>
        <div className="flex flex-col gap-3">
          <SetupTab store={store} isOwner={me.role === "owner"} />
        </div>
      </section>
    </>
  );
}
