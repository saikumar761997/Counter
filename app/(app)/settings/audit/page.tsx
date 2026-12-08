import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

type Entry = {
  id: number;
  at: string;
  store_id: string | null;
  actor_id: string | null;
  table_name: string;
  action: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
};

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const TABLE_LABEL: Record<string, string> = {
  packs: "Pack",
  bins: "Bin",
  stores: "Store",
  profiles: "Employee",
  store_access: "Store access",
  cover_grants: "Cover",
  carton_brands: "Carton brand",
};

function short(v: string | null): string {
  if (v === null) return "—";
  return v.length > 40 ? v.slice(0, 40) + "…" : v;
}

export default async function AuditPage() {
  await requireProfile("manager");
  const supabase = await createClient();
  const [{ data }, people, stores] = await Promise.all([
    supabase
      .from("audit_log")
      .select("id, at, store_id, actor_id, table_name, action, field, old_value, new_value")
      .order("at", { ascending: false })
      .limit(150),
    listEmployees(),
    listStores(),
  ]);
  const who = new Map(people.map((p) => [p.id, p.full_name]));
  const where = new Map(stores.map((s) => [s.id, s.name]));
  const entries = (data ?? []) as Entry[];

  return (
    <>
      <Link href="/settings" className="text-sm text-accent">← Settings</Link>
      <h1 className="font-heading text-2xl font-bold">Change log</h1>
      <p className="text-sm text-muted">Every change to stores, people, bins and packs. Nobody can edit this list.</p>
      <ul className="flex flex-col divide-y divide-line">
        {entries.map((e) => (
          <li key={e.id} className="py-2 text-sm">
            <p className="font-semibold">
              {TABLE_LABEL[e.table_name] ?? e.table_name}{" "}
              {e.action === "update" ? `· ${e.field}: ${short(e.old_value)} → ${short(e.new_value)}` : e.action === "insert" ? "added" : "removed"}
            </p>
            <p className="text-muted">
              {fmt.format(new Date(e.at))} · {e.actor_id ? (who.get(e.actor_id) ?? "Someone") : "System"}
              {e.store_id && where.has(e.store_id) ? ` · ${where.get(e.store_id)}` : ""}
            </p>
          </li>
        ))}
        {entries.length === 0 && <li className="py-2 text-muted">No changes yet.</li>}
      </ul>
    </>
  );
}
