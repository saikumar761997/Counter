// Real store-life scenarios (Dec 11 2026 test pass). Each test is one thing that happens at a
// counter; the DB-side scenarios (two phones closing, wrong store, requests...) ran against
// Supabase in rolled-back transactions.
import { describe, expect, it } from "vitest";
import { computeBin, computeClose, type CloseInput } from "@/lib/close-math";
import { dayRoster, type ScheduleData } from "@/lib/schedule";
import { periodFor, splitOvertime } from "@/lib/pay";
import { ticketTypedComplete } from "@/lib/ticket-entry";
import { tonightBusinessDate } from "@/lib/tonight";

describe("lottery bins", () => {
  it("pack sells out mid-shift and a new pack goes in: both packs count", () => {
    // Old $10 pack had 20 left (tickets 020..000 = 21 tickets), new pack 49 -> 40 = 9 sold.
    const r = computeBin({
      binNo: 2,
      priceCents: 1000,
      lastTicket: 20,
      nowTicket: 40,
      activation: { oldPriceCents: 1000, oldPackFinished: true, newPriceCents: 1000, newStartTicket: 49 },
    });
    expect(r.sold).toBe(30);
    expect(r.amountCents).toBe(30000);
    expect(r.flags).toEqual([]);
  });

  it("new pack at a different price: each pack at its own price", () => {
    const r = computeBin({
      binNo: 4,
      priceCents: 500,
      lastTicket: 2,
      nowTicket: 25,
      activation: { oldPriceCents: 500, oldPackFinished: true, newPriceCents: 2000, newStartTicket: 29 },
    });
    expect(r.amountCents).toBe(3 * 500 + 4 * 2000);
  });

  it("new pack, nothing sold from it yet (number left blank)", () => {
    const r = computeBin({
      binNo: 2,
      priceCents: 1000,
      lastTicket: 0,
      nowTicket: null,
      activation: { oldPriceCents: 1000, oldPackFinished: true, newPriceCents: 1000, newStartTicket: 49 },
    });
    expect(r.sold).toBe(1); // ticket 000 of the old pack
  });

  it("pack marked sold out without a new pack: every ticket down to 000 counts", () => {
    expect(computeBin({ binNo: 3, priceCents: 100, lastTicket: 5, nowTicket: null, packFinished: true }).sold).toBe(6);
  });

  it("number typed higher than last time (wrong bin / unscanned new pack) is flagged, never negative", () => {
    const r = computeBin({ binNo: 7, priceCents: 500, lastTicket: 12, nowTicket: 48 });
    expect(r.sold).toBe(0);
    expect(r.flags[0]?.kind).toBe("bin_went_up");
  });

  it("bins counted out of order give the same total", () => {
    const base = { toleranceCents: 0, pos: null, safeDrops: [], countedDrawerCents: 0, cartons: [] };
    const bins = [
      { binNo: 1, priceCents: 500, lastTicket: 49, nowTicket: 40 },
      { binNo: 2, priceCents: 1000, lastTicket: 20, nowTicket: 18 },
      { binNo: 3, priceCents: 100, lastTicket: 5, nowTicket: 5 },
    ];
    const a = computeClose({ ...base, bins } as CloseInput);
    const b = computeClose({ ...base, bins: [...bins].reverse() } as CloseInput);
    expect(a.countedScratchCents).toBe(6500);
    expect(b.countedScratchCents).toBe(a.countedScratchCents);
  });
});

describe("keypad: typing the printed 3-digit ticket number", () => {
  it("doesn't jump to the next bin on a leading 0 when the last count was one digit", () => {
    // Bin at ticket 9; cashier reads "005" off the ticket.
    expect(ticketTypedComplete("0", 9)).toBe(false);
    expect(ticketTypedComplete("00", 9)).toBe(false);
    expect(ticketTypedComplete("005", 9)).toBe(true);
  });
  it("still jumps right away when typed without zeros", () => {
    expect(ticketTypedComplete("5", 9)).toBe(true);
    expect(ticketTypedComplete("4", 49)).toBe(false);
    expect(ticketTypedComplete("45", 49)).toBe(true);
    expect(ticketTypedComplete("045", 49)).toBe(true);
    expect(ticketTypedComplete("12", 149)).toBe(false);
    expect(ticketTypedComplete("120", 149)).toBe(true);
  });
});

describe("closing after midnight", () => {
  it("a close at 1:30 AM belongs to the night before", () => {
    expect(tonightBusinessDate(new Date("2026-12-11T06:30:00Z"))).toBe("2026-12-10"); // 1:30 AM EST
    expect(tonightBusinessDate(new Date("2026-12-11T12:00:00Z"))).toBe("2026-12-11"); // 7 AM
  });
});

describe("coverage from clock-ins", () => {
  const night = { id: "n", store_id: "heavens", name: "Overnight", starts_at: "22:00:00", ends_at: "06:00:00", needed: 1, sort: 2 };
  const morning = { id: "m", store_id: "heavens", name: "Opening", starts_at: "06:00:00", ends_at: "14:00:00", needed: 1, sort: 0 };
  const base: ScheduleData = { shifts: [morning, night], assignments: [], changes: [], leaves: [] };
  const THU = "2026-12-10";

  it("overnight cashier who clocks in at 9:50 PM covers tonight's overnight", () => {
    const r = dayRoster(THU, { ...base, clockIns: [{ user_id: "raj", store_id: "heavens", clock_in: "x", day: THU, min: 21 * 60 + 50 }] });
    expect(r.find((x) => x.shift.id === "n")!.gaps).toBe(0);
  });

  it("overnight cashier who is late and clocks in at 12:30 AM still covers it", () => {
    const r = dayRoster(THU, { ...base, clockIns: [{ user_id: "raj", store_id: "heavens", clock_in: "x", day: "2026-12-11", min: 30 }] });
    expect(r.find((x) => x.shift.id === "n")!.gaps).toBe(0);
    // ...and doesn't count for the next day's overnight.
    expect(dayRoster("2026-12-11", { ...base, clockIns: [{ user_id: "raj", store_id: "heavens", clock_in: "x", day: "2026-12-11", min: 30 }] })
      .find((x) => x.shift.id === "n")!.gaps).toBe(1);
  });

  it("opener who clocks in at 5:30 AM covers the morning, not last night's overnight", () => {
    const ci = [{ user_id: "ana", store_id: "heavens", clock_in: "x", day: "2026-12-11", min: 5 * 60 + 30 }];
    expect(dayRoster("2026-12-11", { ...base, clockIns: ci }).find((x) => x.shift.id === "m")!.gaps).toBe(0);
    expect(dayRoster(THU, { ...base, clockIns: ci }).find((x) => x.shift.id === "n")!.gaps).toBe(1);
  });
});

describe("pay and overtime", () => {
  const period = periodFor("2026-12-09", "2026-11-30", "weekly"); // Mon Dec 7 - Sun Dec 13
  it("45 hours over two stores in one week: 5 hours overtime", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({
      clock_in: `2026-12-${String(7 + i).padStart(2, "0")}T11:00:00Z`, // 6 AM EST
      clock_out: `2026-12-${String(7 + i).padStart(2, "0")}T20:00:00Z`, // 9 hours
    }));
    const t = splitOvertime(entries, period, new Date("2026-12-14T12:00:00Z"));
    expect(t.regMin).toBe(40 * 60);
    expect(t.otMin).toBe(5 * 60);
  });
  it("overnight Sunday into Monday counts in the week it started", () => {
    const t = splitOvertime(
      [{ clock_in: "2026-12-14T03:00:00Z", clock_out: "2026-12-14T11:00:00Z" }], // Sun 10 PM - Mon 6 AM
      period,
      new Date("2026-12-15T12:00:00Z"),
    );
    expect(t.totalMin).toBe(8 * 60);
  });
});
