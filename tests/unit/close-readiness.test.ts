import { describe, expect, it } from "vitest";
import { missingParts } from "@/lib/close-readiness";

const empty = {
  pos_scratch_cents: null,
  pos_online_cents: null,
  pos_payouts_cents: null,
  pos_cash_sales_cents: null,
  begin_till_cents: null,
  counted_drawer_cents: null,
};
const full = {
  pos_scratch_cents: 21800,
  pos_online_cents: 10200,
  pos_payouts_cents: 0, // zero is a real answer, not "missing"
  pos_cash_sales_cents: 67478,
  begin_till_cents: 16665,
  counted_drawer_cents: 32443,
};

describe("missingParts", () => {
  it("lists every empty section on a fresh close", () => {
    expect(missingParts(empty, [{ remaining: null }]).map((m) => m.label)).toEqual(["till report", "drawer count", "cartons"]);
  });
  it("is empty when everything is filled, including zeros", () => {
    expect(missingParts(full, [{ remaining: 0 }, { remaining: 1 }])).toEqual([]);
  });
  it("catches one missing till field or one uncounted brand", () => {
    expect(missingParts({ ...full, begin_till_cents: null }, []).map((m) => m.step)).toEqual(["pos"]);
    expect(missingParts(full, [{ remaining: 1 }, { remaining: null }]).map((m) => m.step)).toEqual(["cartons"]);
  });
  it("doesn't need cartons when the store tracks none", () => {
    expect(missingParts(full, [])).toEqual([]);
  });
});
