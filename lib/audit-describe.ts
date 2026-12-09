// Turns raw audit_log rows into one plain-English line per change.
import { formatCents } from "./money";
import { formatDay, formatTime } from "./business-date";

export type AuditRow = {
  id: number;
  at: string;
  store_id: string | null;
  actor_id: string | null;
  table_name: string;
  row_id: string;
  action: "insert" | "update" | "delete";
  field: string;
  old_value: string | null;
  new_value: string | null;
};

export type AuditKind = "packs" | "bins" | "people" | "stores" | "time" | "closes" | "cartons" | "checklists";
export const KIND_LABEL: Record<AuditKind, string> = {
  packs: "Packs",
  bins: "Bins",
  people: "People & access",
  stores: "Stores",
  time: "Clock in/out",
  closes: "Closes",
  cartons: "Carton brands",
  checklists: "Checklists",
};
export const KIND_TABLES: Record<AuditKind, string[]> = {
  packs: ["packs"],
  bins: ["bins"],
  people: ["profiles", "store_access", "cover_grants"],
  stores: ["stores"],
  time: ["time_entries"],
  closes: ["closes", "close_bin_counts", "safe_drops", "close_carton_counts"],
  cartons: ["carton_brands"],
  checklists: ["checklist_tasks"],
};
const TABLE_KIND: Record<string, AuditKind> = Object.fromEntries(
  Object.entries(KIND_TABLES).flatMap(([k, ts]) => ts.map((t) => [t, k as AuditKind])),
);

export type AuditContext = {
  people: Map<string, string>;
  stores: Map<string, string>;
  /** bin id -> bin number */
  bins: Map<string, number>;
  /** pack id -> pack facts (for updates, which only carry the changed field) */
  packs: Map<string, { bin_id: string; game_name: string; price_cents: number }>;
  /** time entry id -> who */
  timeEntries: Map<string, { user_id: string; store_id: string }>;
  /** checklist task id -> label */
  tasks: Map<string, string>;
  roleLabel: (r: string) => string;
};

export type AuditEvent = {
  key: string;
  at: string;
  text: string;
  actor: string;
  storeId: string | null;
  kind: AuditKind;
  /** Seed data, automatic bookkeeping, or no person behind it. Hidden by default. */
  system: boolean;
};

const ticket = (n: unknown) => `#${String(n).padStart(3, "0")}`;
const parse = (v: string | null): Record<string, unknown> => {
  if (!v) return {};
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const first = (name: string | undefined) => name ?? "Someone";

/** Group rows written by the same statement (same table, row, time, action) into one event. */
export function groupAudit(rows: AuditRow[]): AuditRow[][] {
  const groups = new Map<string, AuditRow[]>();
  for (const r of rows) {
    const k = `${r.table_name}|${r.row_id}|${r.at}|${r.action}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()];
}

const CLOSE_FIELD: Record<string, string> = {
  pos_scratch_cents: "scratch sales",
  pos_online_cents: "online lotto",
  pos_payouts_cents: "lottery payouts",
  pos_cash_sales_cents: "cash sales",
  begin_till_cents: "beginning till",
  terminal_online_cents: "terminal online sales",
  terminal_payouts_cents: "terminal cashes",
  counted_drawer_cents: "drawer count",
  note: "note",
};

export function describeAudit(group: AuditRow[], ctx: AuditContext): AuditEvent | null {
  const r = group[0];
  const kind = TABLE_KIND[r.table_name] ?? "stores";
  const fields = new Map(group.map((g) => [g.field, g]));
  const n = parse(r.new_value);
  const o = parse(r.old_value);
  const store = (id: unknown) => ctx.stores.get(String(id)) ?? "a store";
  const person = (id: unknown) => first(ctx.people.get(String(id)));
  let text: string | null = null;
  let system = r.actor_id === null;

  switch (r.table_name) {
    case "packs": {
      if (r.action === "insert") {
        text = `Bin ${ctx.bins.get(String(n.bin_id)) ?? "?"}: new pack started — ${n.game_name}, ${formatCents(Number(n.price_cents))}, starts at ${ticket(n.start_ticket)}`;
        break;
      }
      const p = ctx.packs.get(r.row_id);
      const bin = p ? `Bin ${ctx.bins.get(p.bin_id) ?? "?"}` : "A bin";
      if (fields.get("status")?.new_value === "finished") text = `${bin}: pack finished${p ? ` — ${p.game_name}` : ""}`;
      else if (fields.has("last_counted_ticket") && fields.size === 1) {
        // Carried forward by a submitted close: bookkeeping, not a decision.
        text = `${bin}: count carried to ${ticket(fields.get("last_counted_ticket")!.new_value)}`;
        system = true;
      } else if (fields.has("activated_at") && fields.size === 1) {
        text = `${bin}: pack start time adjusted`;
        system = true;
      } else text = `${bin}: pack details changed (${[...fields.keys()].join(", ")})`;
      break;
    }
    case "bins": {
      if (r.action === "insert") text = `Bin ${n.bin_no} added at ${store(n.store_id)}`;
      else if (fields.has("active"))
        text = `Bin ${ctx.bins.get(r.row_id) ?? "?"} ${fields.get("active")!.new_value === "false" ? "turned off" : "turned back on"}`;
      else text = "Bin changed";
      break;
    }
    case "stores": {
      if (r.action === "insert") {
        text = `Store ${n.name} added`;
        break;
      }
      const name = ctx.stores.get(r.row_id) ?? "Store";
      const parts: string[] = [];
      if (fields.has("lat") || fields.has("lng")) parts.push("clock-in location set");
      if (fields.has("geofence_m")) parts.push(`clock-in radius ${fields.get("geofence_m")!.new_value} m`);
      if (fields.has("tolerance_cents"))
        parts.push(
          `tolerance ${formatCents(Number(fields.get("tolerance_cents")!.old_value))} → ${formatCents(Number(fields.get("tolerance_cents")!.new_value))}`,
        );
      if (fields.has("name")) parts.push(`renamed from ${fields.get("name")!.old_value}`);
      if (fields.has("active")) parts.push(fields.get("active")!.new_value === "false" ? "closed" : "reopened");
      if (fields.has("change_safe_units")) parts.push("change safe roll/bundle sizes updated");
      if (fields.has("address")) parts.push("address updated");
      if (fields.has("number")) parts.push(`store number ${fields.get("number")!.new_value ?? "removed"}`);
      text = `${name}: ${parts.join(", ") || "details changed"}`;
      break;
    }
    case "profiles": {
      const who = r.action === "insert" ? String(n.full_name) : (ctx.people.get(r.row_id) ?? "Employee");
      if (r.action === "insert") text = `${who} added as ${ctx.roleLabel(String(n.role))}`;
      else {
        const parts: string[] = [];
        if (fields.has("role"))
          parts.push(`role ${ctx.roleLabel(fields.get("role")!.old_value ?? "")} → ${ctx.roleLabel(fields.get("role")!.new_value ?? "")}`);
        if (fields.has("active")) parts.push(fields.get("active")!.new_value === "false" ? "deactivated" : "reactivated");
        if (fields.has("home_store_id")) parts.push(`home store set to ${store(fields.get("home_store_id")!.new_value)}`);
        if (fields.has("full_name")) parts.push(`name changed from ${fields.get("full_name")!.old_value}`);
        if (fields.has("phone") || fields.has("email")) parts.push("sign-in changed");
        text = `${who}: ${parts.join(", ") || "profile updated"}`;
      }
      break;
    }
    case "store_access": {
      const src = r.action === "delete" ? o : n;
      const who = person(src.user_id);
      const where = store(src.store_id);
      text =
        src.kind === "manages"
          ? r.action === "delete"
            ? `${who} no longer manages ${where}`
            : `${who} now manages ${where}`
          : r.action === "delete"
            ? `${who} can no longer work at ${where}`
            : `${who} can now work at ${where}`;
      break;
    }
    case "cover_grants": {
      if (r.action === "insert") {
        text = `${person(n.user_id)} covering at ${store(n.store_id)} until ${formatTime(String(n.expires_at))}`;
      } else if (fields.has("ended_at")) {
        text = `Cover at ${ctx.stores.get(r.store_id ?? "") ?? "a store"} ended`;
      } else text = "Cover changed";
      break;
    }
    case "carton_brands": {
      if (r.action === "insert") text = `Carton brand ${n.name} now tracked at ${store(n.store_id)}`;
      else if (fields.has("active")) text = `Carton brand ${fields.get("active")!.new_value === "false" ? "no longer tracked" : "tracked again"}`;
      else text = "Carton brand changed";
      break;
    }
    case "time_entries": {
      const e = r.action === "insert" ? { user_id: String(n.user_id), store_id: String(n.store_id) } : ctx.timeEntries.get(r.row_id);
      const who = e ? person(e.user_id) : "Someone";
      if (r.action === "insert" && String(n.added_by_employee) === "true") {
        text = `${who} added a missed shift at ${store(e?.store_id)}`;
      } else if (r.action === "insert") {
        text = `${who} clocked in at ${store(e?.store_id)}${n.note ? " (when the close started)" : ""}`;
      } else if (r.action === "delete") {
        text = `Added shift removed (undone by a manager)`;
      } else if (fields.has("edit_seen_at") && !fields.has("clock_in") && !fields.has("clock_out")) {
        text = `${who}: time edit marked as seen`;
      } else if (fields.has("clock_out") && fields.get("clock_out")!.old_value === null) {
        text = `${who} clocked out`;
      } else {
        const parts: string[] = [];
        for (const f of ["clock_in", "clock_out"] as const) {
          const g = fields.get(f);
          if (g?.new_value) parts.push(`${f === "clock_in" ? "clock-in" : "clock-out"} changed to ${formatDay(g.new_value)} ${formatTime(g.new_value)}`);
        }
        text = `${who}: ${parts.join(", ") || "time entry changed"}`;
      }
      break;
    }
    case "checklist_tasks": {
      if (r.action === "insert") text = `Checklist task added (${n.kind}): ${n.label}`;
      else if (fields.get("active")?.new_value === "false") text = `Checklist task removed: ${ctx.tasks.get(r.row_id) ?? "task"}`;
      else text = `Checklist task changed: ${ctx.tasks.get(r.row_id) ?? "task"}`;
      break;
    }
    case "closes": {
      const parts = [...fields.values()]
        .filter((g) => CLOSE_FIELD[g.field])
        .map((g) =>
          g.field === "note"
            ? "note edited"
            : `${CLOSE_FIELD[g.field]} ${g.old_value === null ? "—" : formatCents(Number(g.old_value))} → ${g.new_value === null ? "—" : formatCents(Number(g.new_value))}`,
        );
      if (!parts.length) return null; // status/result bookkeeping from a re-save
      text = `Submitted close edited at ${ctx.stores.get(r.store_id ?? "") ?? "store"}: ${parts.join(", ")}`;
      break;
    }
    case "close_bin_counts": {
      const g = fields.get("now_ticket");
      if (!g) return null;
      const binNo = r.row_id.split(":")[1] ? ctx.bins.get(r.row_id.split(":")[1]) : undefined;
      text = `Submitted close edited: bin ${binNo ?? "?"} count ${g.old_value ? ticket(g.old_value) : "unchanged"} → ${g.new_value ? ticket(g.new_value) : "unchanged"}`;
      break;
    }
    case "safe_drops":
      text = `Submitted close edited: safe drop ${r.action === "insert" ? "added" : r.action === "delete" ? "removed" : "changed"}`;
      break;
    case "close_carton_counts":
      text = "Submitted close edited: carton count changed";
      break;
    default:
      text = `${r.table_name} ${r.action}`;
  }
  if (!text) return null;
  return {
    key: `a${r.id}`,
    at: r.at,
    text,
    actor: r.actor_id ? first(ctx.people.get(r.actor_id)) : "System",
    storeId: r.store_id,
    kind,
    system,
  };
}
