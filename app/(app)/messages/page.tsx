import Link from "next/link";
import { Check } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { hasRoleAtLeast } from "@/lib/roles";
import { listEmployees, listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { loadMessages, sortForOwner } from "@/lib/messages";
import { MessageBox } from "@/components/messages/MessageBox";
import { MessageList } from "@/components/messages/MessageList";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const me = await requireProfile();
  const { store } = await searchParams;
  const stores = (await listStores()).filter((s) => s.active);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  // ---------- Cashier: write to the owner, see the checks ----------
  if (!hasRoleAtLeast(me.role, "manager")) {
    const supabase = await createClient();
    const { data: entry } = await supabase.from("time_entries").select("store_id").eq("user_id", me.id).is("clock_out", null).maybeSingle();
    const defaultStore = (entry?.store_id as string | undefined) ?? me.home_store_id;
    const mine = await loadMessages({ authorId: me.id, limit: 20 });
    return (
      <>
        <div>
          <h1 className="font-heading text-[30px] leading-tight font-bold">Message owner</h1>
          <p className="mt-1 font-medium text-muted">Anything the owner should know. Add a photo if it helps.</p>
        </div>
        <MessageBox
          orgId={me.org_id}
          stores={stores.map(({ id, name }) => ({ id, name }))}
          defaultStoreId={defaultStore && storeName.has(defaultStore) ? defaultStore : null}
        />
        {mine.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="section-title">Your messages</h2>
            <MessageList rows={mine} owner={false} storeName={storeName} personName={new Map()} />
          </section>
        )}
      </>
    );
  }

  // ---------- Owner / manager: the feed ----------
  const managed = await listManagedStoreIds(me.id, me.role);
  const mineStores = stores.filter((s) => managed.has(s.id));
  const filter = store && mineStores.some((s) => s.id === store) ? store : null;
  const ids = filter ? [filter] : mineStores.map((s) => s.id);
  const [employees, unseen, recent] = await Promise.all([
    listEmployees(),
    loadMessages({ storeIds: ids, unseenOnly: true, limit: 100 }),
    loadMessages({ storeIds: ids, limit: 40 }),
  ]);
  const personName = new Map(employees.map((e) => [e.id, e.full_name]));
  const seen = recent.filter((m) => m.seen_at);
  const self = `/messages${filter ? `?store=${filter}` : ""}`;

  return (
    <>
      <div>
        <h1 className="font-heading text-[30px] leading-tight font-bold">Messages</h1>
        <p className="mt-1 font-medium text-muted">From the counter, newest first. Broken things on top.</p>
      </div>
      {mineStores.length > 1 && (
        <nav className="-mx-5 flex gap-2 overflow-x-auto px-5" aria-label="Filter by store">
          {[{ id: "", name: "All stores" }, ...mineStores].map((s) => {
            const on = (s.id || null) === filter;
            return (
              <Link
                key={s.id || "all"}
                href={s.id ? `/messages?store=${s.id}` : "/messages"}
                aria-current={on ? "page" : undefined}
                className={`pill shrink-0 px-3.5 py-2 text-sm ${on ? "bg-ink text-white" : "bg-[#eceef2] text-[#344054]"}`}
              >
                {s.name}
              </Link>
            );
          })}
        </nav>
      )}
      <section className="flex flex-col gap-2.5">
        <h2 className="section-title">New{unseen.length ? ` · ${unseen.length}` : ""}</h2>
        {unseen.length ? (
          <MessageList rows={sortForOwner(unseen)} owner storeName={storeName} personName={personName} back={self} />
        ) : (
          <div className="card flex items-center gap-3 px-4 py-3.5">
            <span className="grid size-9 place-items-center rounded-[11px] bg-[#ecfdf3] text-ok">
              <Check size={18} aria-hidden />
            </span>
            <span className="font-semibold">You&apos;re caught up.</span>
          </div>
        )}
      </section>
      {seen.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="section-title">Earlier</h2>
          <MessageList rows={seen} owner storeName={storeName} personName={personName} back={self} />
        </section>
      )}
    </>
  );
}
