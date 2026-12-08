import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listAccess, listActiveCovers, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { hasRoleAtLeast } from "@/lib/roles";
import { Notice } from "@/components/ui/Notice";
import { startClose } from "./close/actions";

// Clock in/out and last-shift notes arrive in Step 8.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile();
  const { reason, msg, error } = await searchParams;
  const supabase = await createClient();
  const [stores, access, covers, openEntry, drafts] = await Promise.all([
    listStores(),
    listAccess(me.id),
    listActiveCovers(me.id),
    supabase.from("time_entries").select("store_id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
    supabase.from("closes").select("id, store_id, current_step").eq("status", "draft"),
  ]);
  const active = stores.filter((s) => s.active);
  const allowed = new Set(access.filter((a) => a.kind === "allowed").map((a) => a.store_id));
  const managed = new Set(access.filter((a) => a.kind === "manages").map((a) => a.store_id));
  const covering = new Set(covers.map((c) => c.store_id));
  const draftByStore = new Map((drafts.data ?? []).map((d) => [d.store_id as string, d]));
  const clockedAt = openEntry.data?.store_id as string | undefined;

  // Stores you'd close: where you're clocked in; otherwise every store you can work at, home first.
  const closeStores = clockedAt
    ? active.filter((s) => s.id === clockedAt)
    : [...active].sort((a, b) => Number(b.id === me.home_store_id) - Number(a.id === me.home_store_id));

  function tag(id: string): string {
    if (id === me.home_store_id) return "Home";
    if (covering.has(id)) return "Cover today";
    if (managed.has(id)) return "Manage";
    if (allowed.has(id)) return "Allowed";
    return "Owner";
  }

  return (
    <>
      {reason === "forbidden" && <p className="font-medium text-warn">That page is for managers and owners.</p>}
      <Notice msg={msg} error={error} />
      <h1 className="font-heading text-2xl font-bold">Hi, {me.full_name.split(" ")[0]}</h1>

      <section className="flex flex-col gap-3">
        {closeStores.length === 0 && <p className="text-muted">No stores yet. Ask your manager.</p>}
        {closeStores.map((s, i) => {
          const draft = draftByStore.get(s.id);
          return (
            <form key={s.id} action={startClose}>
              <input type="hidden" name="store_id" value={s.id} />
              <input type="hidden" name="close_id" value={draft?.id ?? crypto.randomUUID()} />
              <button className={i === 0 ? "btn-primary w-full text-xl" : "btn-secondary w-full"}>
                {draft ? "Continue close" : "Close my shift"}
                {closeStores.length > 1 || !clockedAt ? ` · ${s.name}` : ""}
              </button>
            </form>
          );
        })}
        {clockedAt && (
          <p className="text-sm text-muted">Clocked in at {active.find((s) => s.id === clockedAt)?.name}.</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-lg font-bold">Your stores</h2>
        {active.map((s) => (
          <div key={s.id} className="flex min-h-12 items-center justify-between rounded-xl border-2 border-line px-4">
            <span className="font-semibold">
              {s.number ? `#${s.number} ` : ""}
              {s.name}
            </span>
            <span className="text-sm text-muted">{tag(s.id)}</span>
          </div>
        ))}
      </section>

      {me.role === "shift_lead" && (
        <Link href="/bins" className="btn-secondary">Scratch bins (activate packs)</Link>
      )}
      {hasRoleAtLeast(me.role, "manager") && (
        <div className="flex flex-col gap-3">
          <Link href="/tonight" className="btn-secondary">Tonight</Link>
          <Link href="/settings" className="btn-secondary">Settings</Link>
        </div>
      )}
    </>
  );
}
