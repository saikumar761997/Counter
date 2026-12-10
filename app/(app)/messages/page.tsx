import Link from "next/link";
import { Check } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { hasRoleAtLeast } from "@/lib/roles";
import { listEmployees, listManagedStoreIds, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { loadMessages, needsLook, sortForOwner } from "@/lib/messages";
import { Notice } from "@/components/ui/Notice";
import { LiveRefresh } from "@/components/now/LiveRefresh";
import { MessageBox } from "@/components/messages/MessageBox";
import { MessageList } from "@/components/messages/MessageList";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; view?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile();
  const { store, view, msg, error } = await searchParams;
  const stores = (await listStores()).filter((s) => s.active);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const employees = await listEmployees();
  const personName = new Map(employees.map((e) => [e.id, e.full_name]));

  // ---------- Staff: write to the owner, see what's still open at the store ----------
  if (!hasRoleAtLeast(me.role, "manager")) {
    const supabase = await createClient();
    const { data: entry } = await supabase.from("time_entries").select("store_id").eq("user_id", me.id).is("clock_out", null).maybeSingle();
    const defaultStore = (entry?.store_id as string | undefined) ?? me.home_store_id;
    const [open, mineDone] = await Promise.all([
      loadMessages({ storeIds: stores.map((s) => s.id), status: "open", limit: 40 }),
      loadMessages({ mineId: me.id, status: "done", limit: 10 }),
    ]);
    return (
      <>
        <LiveRefresh />
        <Notice msg={msg} error={error} />
        <div>
          <h1 className="font-heading text-[30px] leading-tight font-bold">Message owner</h1>
          <p className="mt-1 font-medium text-muted">Anything the owner should know. Add a photo if it helps.</p>
        </div>
        <MessageBox
          orgId={me.org_id}
          stores={stores.map(({ id, name }) => ({ id, name }))}
          defaultStoreId={defaultStore && storeName.has(defaultStore) ? defaultStore : null}
          openRequests={open.map(({ id, store_id, body, bumps }) => ({ id, store_id, body, bumps }))}
        />
        {open.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <div>
              <h2 className="section-title">Still open</h2>
              <p className="text-[13px] text-muted">Still need it? Tap ★ instead of sending it again. Came in or fixed? Tap Done.</p>
            </div>
            <MessageList rows={open} owner={false} meId={me.id} storeName={storeName} personName={personName} />
          </section>
        )}
        {mineDone.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="section-title">Done</h2>
            <MessageList rows={mineDone} owner={false} meId={me.id} storeName={storeName} personName={personName} />
          </section>
        )}
      </>
    );
  }

  // ---------- Owner / manager: requests until they're done ----------
  const managed = await listManagedStoreIds(me.id, me.role);
  const mineStores = stores.filter((s) => managed.has(s.id));
  const filter = store && mineStores.some((s) => s.id === store) ? store : null;
  const ids = filter ? [filter] : mineStores.map((s) => s.id);
  const showDone = view === "done";
  const rows = showDone ? await loadMessages({ storeIds: ids, status: "done", limit: 60 }) : sortForOwner(await loadMessages({ storeIds: ids, status: "open", limit: 200 }));
  const fresh = showDone ? 0 : rows.filter(needsLook).length;
  const qs = (o: { store?: string | null; view?: string | null }) => {
    const p = new URLSearchParams();
    const st = o.store === undefined ? filter : o.store;
    const vw = o.view === undefined ? (showDone ? "done" : null) : o.view;
    if (st) p.set("store", st);
    if (vw) p.set("view", vw);
    const s = p.toString();
    return `/messages${s ? `?${s}` : ""}`;
  };
  const self = qs({});

  return (
    <>
      <LiveRefresh seconds={30} />
      <Notice msg={msg} error={error} />
      <div>
        <h1 className="font-heading text-[30px] leading-tight font-bold">Requests</h1>
        <p className="mt-1 font-medium text-muted">
          {showDone ? "Finished requests." : `${rows.length} open${fresh ? ` · ${fresh} new or ★ again` : ""}. Tap Done when it's handled.`}
        </p>
      </div>
      <div className="flex rounded-xl bg-[#eceef2] p-[3px]" role="tablist">
        {(
          [
            [null, "Open"],
            ["done", "Done"],
          ] as const
        ).map(([v, label]) => {
          const on = (v === "done") === showDone;
          return (
            <Link
              key={label}
              href={qs({ view: v })}
              role="tab"
              aria-selected={on}
              className={`flex-1 rounded-[9px] py-2 text-center text-sm font-semibold transition ${on ? "bg-white text-ink shadow-[0_1px_2px_rgba(16,24,40,0.08)]" : "text-muted"}`}
            >
              {label}
            </Link>
          );
        })}
      </div>
      {mineStores.length > 1 && (
        <nav className="-mx-5 flex gap-2 overflow-x-auto px-5" aria-label="Filter by store">
          {[{ id: "", name: "All stores" }, ...mineStores].map((s) => {
            const on = (s.id || null) === filter;
            return (
              <Link
                key={s.id || "all"}
                href={qs({ store: s.id || null })}
                aria-current={on ? "page" : undefined}
                className={`pill shrink-0 px-3.5 py-2 text-sm ${on ? "bg-ink text-white" : "bg-[#eceef2] text-[#344054]"}`}
              >
                {s.name}
              </Link>
            );
          })}
        </nav>
      )}
      {rows.length ? (
        <MessageList rows={rows} owner storeName={storeName} personName={personName} back={self} />
      ) : (
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="grid size-9 place-items-center rounded-[11px] bg-[#ecfdf3] text-ok">
            <Check size={18} aria-hidden />
          </span>
          <span className="font-semibold">{showDone ? "Nothing finished yet." : "All clear. No open requests."}</span>
        </div>
      )}
    </>
  );
}
