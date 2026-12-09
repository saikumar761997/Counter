import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listEmployees, listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { formatDay, formatTime } from "@/lib/business-date";
import {
  describeAudit,
  groupAudit,
  KIND_LABEL,
  KIND_TABLES,
  type AuditEvent,
  type AuditKind,
  type AuditRow,
} from "@/lib/audit-describe";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; type?: string; person?: string; system?: string }>;
}) {
  await requireProfile("manager");
  const sp = await searchParams;
  const store = sp.store && UUID.test(sp.store) ? sp.store : "";
  const person = sp.person && UUID.test(sp.person) ? sp.person : "";
  const type = (sp.type && sp.type in KIND_TABLES ? sp.type : "") as AuditKind | "";
  const showSystem = sp.system === "1";

  const supabase = await createClient();
  let q = supabase
    .from("audit_log")
    .select("id, at, store_id, actor_id, table_name, row_id, action, field, old_value, new_value")
    .order("at", { ascending: false })
    .limit(400);
  if (store) q = q.eq("store_id", store);
  if (person) q = q.eq("actor_id", person);
  if (type) q = q.in("table_name", KIND_TABLES[type]);
  let cq = supabase
    .from("closes")
    .select("id, store_id, submitted_at, submitted_by, balanced, result")
    .eq("status", "submitted")
    .order("submitted_at", { ascending: false })
    .limit(60);
  if (store) cq = cq.eq("store_id", store);
  if (person) cq = cq.eq("submitted_by", person);

  const [{ data }, { data: closeRows }, people, stores, { data: binRows }] = await Promise.all([
    q,
    !type || type === "closes" ? cq : Promise.resolve({ data: [] }),
    listEmployees(),
    listStores(),
    supabase.from("bins").select("id, bin_no"),
  ]);
  const rows = (data ?? []) as AuditRow[];
  const ids = (t: string) => [...new Set(rows.filter((r) => r.table_name === t && r.action !== "insert").map((r) => r.row_id))];
  const [packRows, entryRows, taskRows] = await Promise.all([
    ids("packs").length ? supabase.from("packs").select("id, bin_id, game_name, price_cents").in("id", ids("packs")) : { data: [] },
    ids("time_entries").length ? supabase.from("time_entries").select("id, user_id, store_id").in("id", ids("time_entries")) : { data: [] },
    ids("checklist_tasks").length ? supabase.from("checklist_tasks").select("id, label").in("id", ids("checklist_tasks")) : { data: [] },
  ]);

  const ctx = {
    people: new Map(people.map((p) => [p.id, p.full_name])),
    stores: new Map(stores.map((s) => [s.id, s.name])),
    bins: new Map((binRows ?? []).map((b) => [b.id as string, b.bin_no as number])),
    packs: new Map((packRows.data ?? []).map((p) => [p.id as string, p as { bin_id: string; game_name: string; price_cents: number }])),
    timeEntries: new Map((entryRows.data ?? []).map((e) => [e.id as string, e as { user_id: string; store_id: string }])),
    tasks: new Map((taskRows.data ?? []).map((t) => [t.id as string, t.label as string])),
    roleLabel: (r: string) => ROLE_LABEL[r as Role] ?? r,
  };

  const events: AuditEvent[] = groupAudit(rows)
    .map((g) => describeAudit(g, ctx))
    .filter((e): e is AuditEvent => e !== null);
  for (const c of closeRows ?? []) {
    const headline = (c.result as { headline?: string } | null)?.headline ?? (c.balanced ? "Balanced" : "Not balanced");
    events.push({
      key: `c${c.id}`,
      at: c.submitted_at as string,
      text: `Close submitted at ${ctx.stores.get(c.store_id as string) ?? "store"} — ${headline.replace(" ✓", "")}`,
      actor: ctx.people.get(c.submitted_by as string) ?? "Someone",
      storeId: c.store_id as string,
      kind: "closes",
      system: false,
    });
  }
  const visible = events
    .filter((e) => showSystem || !e.system)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 200);
  const hiddenCount = events.filter((e) => e.system).length;

  return (
    <>
      <Link href="/settings" className="text-sm font-semibold text-muted">← Settings</Link>
      <h1 className="font-heading text-[28px] leading-tight font-bold">Change log</h1>
      <p className="text-sm text-muted">Who changed what, and when. Nobody can edit this list.</p>

      <form className="grid grid-cols-2 gap-2">
        <select name="store" defaultValue={store} className="field text-base" aria-label="Store">
          <option value="">All stores</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select name="type" defaultValue={type} className="field text-base" aria-label="Type">
          <option value="">All changes</option>
          {(Object.keys(KIND_LABEL) as AuditKind[]).map((k) => (
            <option key={k} value={k}>{KIND_LABEL[k]}</option>
          ))}
        </select>
        <select name="person" defaultValue={person} className="field col-span-2 text-base" aria-label="Person">
          <option value="">Everyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.full_name}</option>
          ))}
        </select>
        <label className="col-span-2 flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" name="system" value="1" defaultChecked={showSystem} className="size-5 accent-accent" />
          Show system changes{!showSystem && hiddenCount ? ` (${hiddenCount} hidden)` : ""}
        </label>
        <button className="btn-secondary col-span-2">Filter</button>
      </form>

      <ul className="flex flex-col divide-y divide-line">
        {visible.map((e) => (
          <li key={e.key} className="py-3">
            <p className="font-medium">{e.text}</p>
            <p className="text-sm text-muted">
              {e.actor} · {formatDay(e.at)}, {formatTime(e.at)}
            </p>
          </li>
        ))}
        {visible.length === 0 && <li className="py-2 text-muted">No changes match.</li>}
      </ul>
    </>
  );
}
