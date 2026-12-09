import { describe, expect, it } from "vitest";
import { describeAudit, groupAudit, type AuditContext, type AuditRow } from "@/lib/audit-describe";

const ctx: AuditContext = {
  people: new Map([
    ["lee", "Lee Lead"],
    ["casey", "Casey Cashier"],
  ]),
  stores: new Map([
    ["derry", "Derry"],
    ["dunb", "Dunbarton"],
  ]),
  bins: new Map([["bin3", 3]]),
  packs: new Map([["pack1", { bin_id: "bin3", game_name: "$10 Game 3", price_cents: 1000 }]]),
  timeEntries: new Map([["t1", { user_id: "casey", store_id: "derry" }]]),
  tasks: new Map(),
  roleLabel: (r) => ({ cashier: "Cashier", shift_lead: "Shift lead" })[r] ?? r,
};
const row = (p: Partial<AuditRow>): AuditRow => ({
  id: 1,
  at: "2026-12-08T23:32:34Z",
  store_id: "derry",
  actor_id: "lee",
  table_name: "packs",
  row_id: "pack1",
  action: "update",
  field: "*",
  old_value: null,
  new_value: null,
  ...p,
});

describe("describeAudit", () => {
  it("pack activation reads like a sentence", () => {
    const e = describeAudit(
      [row({ action: "insert", new_value: JSON.stringify({ bin_id: "bin3", game_name: "$10 Game 3", price_cents: 1000, start_ticket: 29 }) })],
      ctx,
    )!;
    expect(e.text).toBe("Bin 3: new pack started — $10 Game 3, $10.00, starts at #029");
    expect(e.actor).toBe("Lee Lead");
    expect(e.system).toBe(false);
  });

  it("bookkeeping and seed rows are marked system", () => {
    expect(describeAudit([row({ field: "activated_at", old_value: "a", new_value: "b" })], ctx)!.system).toBe(true);
    expect(describeAudit([row({ field: "last_counted_ticket", old_value: "48", new_value: "44" })], ctx)!.system).toBe(true);
    expect(describeAudit([row({ actor_id: null, table_name: "stores", row_id: "derry", field: "name", old_value: "D", new_value: "Derry" })], ctx)!.actor).toBe("System");
  });

  it("groups fields changed together into one line", () => {
    const rows = [
      row({ id: 1, table_name: "profiles", row_id: "casey", field: "role", old_value: "cashier", new_value: "shift_lead" }),
      row({ id: 2, table_name: "profiles", row_id: "casey", field: "home_store_id", old_value: "derry", new_value: "dunb" }),
    ];
    const groups = groupAudit(rows);
    expect(groups).toHaveLength(1);
    expect(describeAudit(groups[0], ctx)!.text).toBe("Casey Cashier: role Cashier → Shift lead, home store set to Dunbarton");
  });

  it("access, covers and clock-outs", () => {
    expect(
      describeAudit([row({ table_name: "store_access", action: "insert", new_value: JSON.stringify({ user_id: "casey", store_id: "dunb", kind: "allowed" }) })], ctx)!.text,
    ).toBe("Casey Cashier can now work at Dunbarton");
    expect(describeAudit([row({ table_name: "time_entries", row_id: "t1", field: "clock_out", old_value: null, new_value: "2026-12-09T03:55:00Z" })], ctx)!.text).toBe(
      "Casey Cashier clocked out",
    );
    expect(
      describeAudit([row({ table_name: "stores", row_id: "derry", field: "tolerance_cents", old_value: "1000", new_value: "500" })], ctx)!.text,
    ).toBe("Derry: tolerance $10.00 → $5.00");
  });
});
