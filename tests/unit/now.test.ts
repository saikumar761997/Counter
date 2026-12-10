import { describe, expect, it } from "vitest";
import { almostOut, buildNeeds, dayBefore, duration, notOpened, nowDates, shortName } from "@/lib/now";

const fmt = (iso: string) => iso.slice(11, 16);
const base = {
  storeName: new Map([
    ["s1", "Derry"],
    ["s2", "Dunbarton"],
  ]),
  personName: new Map([["u1", "Kim Tran"]]),
  dates: { live: "2026-12-09", lastNight: "2026-12-08" },
  closes: [],
  openFlags: [],
  skippedByClose: new Map(),
  openEntries: [],
  lastCloseAt: new Map(),
  lowCartons: [],
  emptyBins: [],
  edits: [],
  formatTime: fmt,
  formatDay: (iso: string) => iso.slice(0, 10),
  money: (c: number) => `${c}`,
};

describe("now dates", () => {
  it("shows last night until noon, then live", () => {
    // 7:15 AM New York on Dec 9
    expect(nowDates(new Date("2026-12-09T12:15:00Z"))).toEqual({ live: "2026-12-09", lastNight: "2026-12-08", morning: true });
    // 3:30 PM
    expect(nowDates(new Date("2026-12-09T20:30:00Z")).morning).toBe(false);
    // 2 AM Dec 10 is still Dec 9's shift
    expect(nowDates(new Date("2026-12-10T07:00:00Z"))).toEqual({ live: "2026-12-09", lastNight: "2026-12-08", morning: false });
  });
  it("handles month edges", () => {
    expect(dayBefore("2026-12-01")).toBe("2026-11-30");
  });
});

describe("helpers", () => {
  it("formats durations and names", () => {
    expect(duration(13 * 3_600_000 + 10 * 60_000)).toBe("13h 10m");
    expect(duration(5 * 60_000)).toBe("5m");
    expect(shortName("Maria Jones")).toBe("Maria J.");
    expect(shortName("Dev")).toBe("Dev");
  });
  it("calls a pack almost out at 10% or 5 tickets", () => {
    // Next ticket 4 = tickets 004..000 left = 5.
    expect(almostOut({ last_counted_ticket: 4, pack_size: 30 })).toBe(true);
    expect(almostOut({ last_counted_ticket: 14, pack_size: 150 })).toBe(true);
    expect(almostOut({ last_counted_ticket: 15, pack_size: 150 })).toBe(false);
    expect(almostOut({ last_counted_ticket: 0, pack_size: 150 })).toBe(true);
  });
});

describe("needs you", () => {
  const now = new Date("2026-12-10T02:00:00Z");
  it("lists shorts by store and bin, never by person", () => {
    const items = buildNeeds({
      ...base,
      now,
      closes: [
        { id: "c1", store_id: "s1", business_date: "2026-12-08", submitted_at: "2026-12-09T04:00:00Z", balanced: false, lottery_over_short_cents: -3000, cash_over_short_cents: 0 },
      ],
      openFlags: [
        { close_id: "c1", bin_no: 12, kind: "bin_unusual" },
        { close_id: "c1", bin_no: 4, kind: "lottery_gap" },
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ tone: "red", title: "Lottery short · Derry", detail: "Last night's close · Bins 4, 12", amountCents: -3000 });
  });
  it("drops a close once its flags are resolved", () => {
    const items = buildNeeds({
      ...base,
      now,
      closes: [{ id: "c1", store_id: "s1", business_date: "2026-12-08", submitted_at: "x", balanced: false, lottery_over_short_cents: -3000, cash_over_short_cents: 0 }],
    });
    expect(items).toHaveLength(0);
  });
  it("flags shifts open over 12 hours with a suggested clock-out at the last close", () => {
    const items = buildNeeds({
      ...base,
      now,
      openEntries: [
        { id: "e1", user_id: "u1", store_id: "s2", clock_in: "2026-12-09T12:32:00Z" },
        { id: "e2", user_id: "u1", store_id: "s1", clock_in: "2026-12-09T20:00:00Z" },
      ],
      lastCloseAt: new Map([["s2", "2026-12-09T23:00:00Z"]]),
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "long", title: "Long shift · Dunbarton", suggestedOut: "2026-12-09T23:00:00Z" });
  });
  it("groups low cartons and empty bins per store, and only big time edits", () => {
    const items = buildNeeds({
      ...base,
      now,
      lowCartons: [
        { store_id: "s2", name: "Newport", remaining: 4 },
        { store_id: "s2", name: "Marlboro Red", remaining: 3 },
      ],
      emptyBins: [{ store_id: "s1", bin_no: 7 }],
      edits: [
        { id: "t1", user_id: "u1", store_id: "s1", clock_in: "2026-12-08T13:00:00Z", clock_out: "2026-12-08T22:00:00Z", orig_clock_in: null, orig_clock_out: null, added_by_employee: false, edit_minutes: 150 },
        { id: "t2", user_id: "u1", store_id: "s1", clock_in: "2026-12-08T13:00:00Z", clock_out: null, orig_clock_in: null, orig_clock_out: null, added_by_employee: false, edit_minutes: 20 },
      ],
    });
    expect(items.map((i) => i.title)).toEqual(["Low cartons · Dunbarton", "Empty scratch bin · Derry", "Time edited · Derry"]);
    expect(items[0].detail).toBe("Marlboro Red 3 · Newport 4");
    expect(items[2].detail).toBe("Kim T. moved 2026-12-08 by 2h 30m");
  });
});

describe("store hasn't opened", () => {
  const store = { opens_at: "06:00:00", open_alert_minutes: 60 };
  // 7:30 AM New York on Dec 9 = 12:30 UTC
  const at730 = new Date("2026-12-09T12:30:00Z");
  it("shows after opening + the owner's delay when nobody clocked in", () => {
    expect(notOpened(at730, store, [])).toBe(true);
    expect(notOpened(at730, store, ["2026-12-08T22:00:00Z"])).toBe(true); // last night does not count
  });
  it("stays quiet before the delay, once someone clocks in, when off, or late in the day", () => {
    expect(notOpened(new Date("2026-12-09T11:30:00Z"), store, [])).toBe(false); // 6:30 AM
    expect(notOpened(at730, store, ["2026-12-09T11:20:00Z"])).toBe(false); // in at 6:20
    expect(notOpened(at730, store, ["2026-12-09T10:10:00Z"])).toBe(false); // in early, 5:10
    expect(notOpened(at730, { opens_at: "06:00:00", open_alert_minutes: null }, [])).toBe(false);
    expect(notOpened(new Date("2026-12-09T20:00:00Z"), store, [])).toBe(false); // 3 PM
  });
  it("reads as a store notice", () => {
    const items = buildNeeds({ ...base, now: at730, notOpenedStores: [{ store_id: "s2", opens_at: "06:00:00" }] });
    expect(items[0]).toMatchObject({ kind: "open", title: "Dunbarton hasn't opened yet", detail: "Opens 6:00 AM · nobody clocked in" });
  });
});
