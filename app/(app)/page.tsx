import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listAccess, listActiveCovers, listStores } from "@/lib/data";
import { hasRoleAtLeast } from "@/lib/roles";

// Clock-in and "Close my shift" arrive in later steps.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const me = await requireProfile();
  const { reason } = await searchParams;
  const [stores, access, covers] = await Promise.all([
    listStores(),
    listAccess(me.id),
    listActiveCovers(me.id),
  ]);
  const allowed = new Set(access.filter((a) => a.kind === "allowed").map((a) => a.store_id));
  const managed = new Set(access.filter((a) => a.kind === "manages").map((a) => a.store_id));
  const covering = new Set(covers.map((c) => c.store_id));

  function tag(id: string): string {
    if (id === me.home_store_id) return "Home";
    if (covering.has(id)) return "Cover today";
    if (managed.has(id)) return "Manage";
    if (allowed.has(id)) return "Allowed";
    return "Owner";
  }

  return (
    <>
      {reason === "forbidden" && (
        <p className="font-medium text-warn">That page is for managers and owners.</p>
      )}
      <h1 className="font-heading text-2xl font-bold">Hi, {me.full_name.split(" ")[0]}</h1>
      <button className="btn-primary" disabled>
        Close my shift
      </button>
      <p className="text-sm text-muted">Clock-in and shift close are coming in the next steps.</p>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading text-lg font-bold">Your stores</h2>
        {stores.length === 0 && <p className="text-muted">No stores yet. Ask your manager.</p>}
        {stores.map((s) => (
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
