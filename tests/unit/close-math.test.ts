import { describe, expect, it } from "vitest";
import { binAverage, computeBin, computeClose, type CloseInput } from "@/lib/close-math";
import { dec7Bins, dec7Input } from "../fixtures/dec7-derry";

describe("Dec 7 2026, Store #43 Derry", () => {
  const r = computeClose(dec7Input);

  it("the 9 sheet bins sum to $201 and all bins to $248", () => {
    const sheetBins = new Set([1, 5, 8, 9, 11, 24, 25, 26, 33]);
    const sheetTotal = r.bins.filter((b) => sheetBins.has(b.binNo)).reduce((s, b) => s + b.amountCents, 0);
    expect(sheetTotal).toBe(20100);
    expect(r.countedScratchCents).toBe(24800);
  });

  it("has 12 filler bins selling $47 and 19 unchanged", () => {
    const sheetBins = new Set([1, 5, 8, 9, 11, 24, 25, 26, 33]);
    const filler = r.bins.filter((b) => !sheetBins.has(b.binNo) && b.sold > 0);
    expect(filler).toHaveLength(12);
    expect(filler.reduce((s, b) => s + b.amountCents, 0)).toBe(4700);
    expect(r.bins.filter((b) => !sheetBins.has(b.binNo) && b.sold === 0)).toHaveLength(19);
  });

  it("is lottery short $30.00 (−3000 cents)", () => {
    expect(r.lotteryOverShortCents).toBe(-3000);
  });

  it("headline names bins 8 and 25", () => {
    expect(r.headline).toBe("Lottery short $30.00 — check bins 8 and 25");
    expect(r.recheckBins).toEqual([8, 25]);
    expect(r.balanced).toBe(false);
  });

  it("bin 8 went up with the exact cashier message, and counts as 0 sold", () => {
    const bin8 = r.bins.find((b) => b.binNo === 8)!;
    expect(bin8.sold).toBe(0);
    expect(bin8.flags[0].message).toBe("Bin 8: number went up (42 → 43). Recount or activate new pack.");
  });

  it("bin 25 is unusual (7 sold vs about 2 usual)", () => {
    const bin25 = r.bins.find((b) => b.binNo === 25)!;
    expect(bin25.sold).toBe(7);
    expect(bin25.flags.map((f) => f.kind)).toEqual(["bin_unusual"]);
  });

  it("cash balances at $324.43", () => {
    expect(r.expectedDrawerCents).toBe(32443);
    expect(r.cashOverShortCents).toBe(0);
  });

  it("checklist: scratch flagged; cash, safe drops, online, payouts, cartons ok", () => {
    const status = Object.fromEntries(r.checks.map((c) => [c.key, c.status]));
    expect(status).toEqual({
      scratch: "flag",
      cash: "ok",
      safe_drops: "ok",
      online: "ok",
      payouts: "ok",
      cartons: "ok",
    });
  });

  it("without bin history, only the flagged bin 8 is named", () => {
    const noHistory = computeClose({ ...dec7Input, bins: dec7Bins().map((b) => ({ ...b, history: [] })) });
    expect(noHistory.lotteryOverShortCents).toBe(-3000);
    expect(noHistory.headline).toBe("Lottery short $30.00 — check bin 8");
  });
});

describe("computeBin", () => {
  const base = { binNo: 3, priceCents: 500, history: [] as number[] };

  it("sold = last − now", () => {
    expect(computeBin({ ...base, lastTicket: 57, nowTicket: 50 })).toMatchObject({ sold: 7, amountCents: 3500 });
  });

  it("unchanged (now = null) sells nothing", () => {
    expect(computeBin({ ...base, lastTicket: 57, nowTicket: null })).toMatchObject({ sold: 0, amountCents: 0, flags: [] });
  });

  it("number went up: flag, sold 0, never negative", () => {
    const r = computeBin({ ...base, lastTicket: 10, nowTicket: 15 });
    expect(r.sold).toBe(0);
    expect(r.amountCents).toBe(0);
    expect(r.flags[0].kind).toBe("bin_went_up");
  });

  it("pack finished toggle: sold everything left (tickets count down to 000)", () => {
    expect(computeBin({ ...base, lastTicket: 6, nowTicket: null, packFinished: true })).toMatchObject({
      sold: 7,
      amountCents: 3500,
    });
  });

  it("bin with no active pack is skipped", () => {
    expect(computeBin({ ...base, lastTicket: null, nowTicket: 12 })).toMatchObject({ skipped: true, sold: 0, amountCents: 0 });
  });

  it("new pack, old one finished: old last + (new start − now), no flag", () => {
    const r = computeBin({
      ...base,
      lastTicket: 4,
      nowTicket: 95,
      activation: { oldPriceCents: 500, oldPackFinished: true, newPriceCents: 500, newStartTicket: 100 },
    });
    expect(r.sold).toBe(5 + 5);
    expect(r.amountCents).toBe(5000);
    expect(r.flags).toEqual([]);
  });

  it("new pack, old one pulled with tickets left: old pack doesn't count", () => {
    const r = computeBin({
      ...base,
      lastTicket: 30,
      nowTicket: 97,
      activation: { oldPriceCents: 500, oldPackFinished: false, newPriceCents: 500, newStartTicket: 100 },
    });
    expect(r.sold).toBe(3);
  });

  it("new pack at a different price uses each pack's own price", () => {
    const r = computeBin({
      ...base,
      lastTicket: 2,
      nowTicket: 48,
      activation: { oldPriceCents: 500, oldPackFinished: true, newPriceCents: 1000, newStartTicket: 50 },
    });
    expect(r.amountCents).toBe(3 * 500 + 2 * 1000);
  });

  it("new pack activated in an empty bin", () => {
    const r = computeBin({
      ...base,
      lastTicket: null,
      nowTicket: 140,
      activation: { oldPriceCents: 0, oldPackFinished: false, newPriceCents: 200, newStartTicket: 150 },
    });
    expect(r).toMatchObject({ skipped: false, sold: 10, amountCents: 2000 });
  });

  it("new pack but number above its start: flag, new pack sold 0", () => {
    const r = computeBin({
      ...base,
      lastTicket: 3,
      nowTicket: 120,
      activation: { oldPriceCents: 500, oldPackFinished: true, newPriceCents: 500, newStartTicket: 100 },
    });
    expect(r.sold).toBe(4);
    expect(r.flags[0].kind).toBe("bin_went_up");
  });

  it("garbage ticket number is flagged, not counted", () => {
    const r = computeBin({ ...base, lastTicket: 10, nowTicket: -2 });
    expect(r.sold).toBe(0);
    expect(r.flags[0].kind).toBe("bin_bad_number");
  });

  it("unusual needs at least 3 closes of history", () => {
    expect(computeBin({ ...base, lastTicket: 30, nowTicket: 10, history: [1, 1] }).flags).toEqual([]);
    expect(computeBin({ ...base, lastTicket: 30, nowTicket: 10, history: [1, 1, 1] }).flags[0].kind).toBe("bin_unusual");
  });

  it("unusual uses only the last 10 closes", () => {
    expect(binAverage([100, 100, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1])).toBe(1);
  });

  it("selling exactly 3x the average is not unusual", () => {
    expect(computeBin({ ...base, lastTicket: 9, nowTicket: 0, history: [3, 3, 3] }).flags).toEqual([]);
  });
});

describe("computeClose", () => {
  const minimal = (over: Partial<CloseInput> = {}): CloseInput => ({
    toleranceCents: 1000,
    pos: { scratchSalesCents: 1000, onlineSalesCents: 0, payoutsCents: 0, cashSalesCents: 10000, beginningTillCents: 5000 },
    bins: [{ binNo: 1, priceCents: 500, lastTicket: 10, nowTicket: 8 }],
    safeDrops: [],
    countedDrawerCents: 15000,
    cartons: [],
    ...over,
  });

  it("balanced close", () => {
    const r = computeClose(minimal());
    expect(r.balanced).toBe(true);
    expect(r.headline).toBe("Balanced ✓");
    expect(r.flags).toEqual([]);
  });

  it("gap within tolerance is still balanced; just over is not", () => {
    expect(computeClose(minimal({ pos: { ...minimal().pos!, scratchSalesCents: 2000 } })).balanced).toBe(true); // over $10.00
    const r = computeClose(minimal({ pos: { ...minimal().pos!, scratchSalesCents: 2001 } }));
    expect(r.balanced).toBe(false);
    expect(r.lotteryOverShortCents).toBe(1001);
    expect(r.headline).toBe("Lottery over $10.01 — check bin 1");
  });

  it("cash short shows in the headline", () => {
    const r = computeClose(minimal({ countedDrawerCents: 13000 }));
    expect(r.cashOverShortCents).toBe(-2000);
    expect(r.headline).toBe("Cash short $20.00");
  });

  it("safe drops reduce expected drawer; a drop without a time is a warning", () => {
    const r = computeClose(minimal({ safeDrops: [{ amountCents: 5000, time: null }], countedDrawerCents: 10000 }));
    expect(r.expectedDrawerCents).toBe(10000);
    expect(r.balanced).toBe(true);
    expect(r.flags.map((f) => f.kind)).toEqual(["safe_drop_invalid"]);
  });

  it("online lotto mismatch vs terminal is a warning; not entered is info", () => {
    const r = computeClose(
      minimal({ pos: { ...minimal().pos!, onlineSalesCents: 10200 }, terminal: { onlineSalesCents: 10000, payoutsCents: null } }),
    );
    expect(r.checks.find((c) => c.key === "online")!.status).toBe("flag");
    expect(r.checks.find((c) => c.key === "payouts")!.status).toBe("info");
    expect(r.balanced).toBe(true);
  });

  it("carton count dropped more than cartons sold", () => {
    const r = computeClose(minimal({ cartons: [{ brand: "Marlboro", previousCount: 10, remaining: 6, sold: 3 }] }));
    expect(r.flags[0].message).toBe("Marlboro: count dropped by 4 but 3 rang up (1 unaccounted). Recount.");
  });

  it("carton check is skipped when sold isn't entered", () => {
    const r = computeClose(minimal({ cartons: [{ brand: "Camel", previousCount: 10, remaining: 2, sold: null }] }));
    expect(r.flags).toEqual([]);
  });

  it("an uncounted carton brand says 'Not counted', never a green check", () => {
    const r = computeClose(minimal({ cartons: [{ brand: "Camel", previousCount: 1, remaining: null, sold: null }] }));
    const c = r.checks.find((x) => x.key === "cartons")!;
    expect(c.status).toBe("flag");
    expect(c.detail).toBe("Not counted: Camel");
  });

  it("with no flagged bins, recheck names the 2 biggest sellers", () => {
    const r = computeClose(
      minimal({
        pos: { ...minimal().pos!, scratchSalesCents: 0 },
        bins: [
          { binNo: 4, priceCents: 1000, lastTicket: 10, nowTicket: 8 },
          { binNo: 2, priceCents: 500, lastTicket: 10, nowTicket: 9 },
          { binNo: 7, priceCents: 3000, lastTicket: 10, nowTicket: 9 },
        ],
      }),
    );
    expect(r.recheckBins).toEqual([4, 7]);
  });

  it("rejects non-integer money", () => {
    expect(() => computeClose(minimal({ countedDrawerCents: 150.5 }))).toThrow();
  });
});

describe("close without a till report", () => {
  const minimal = (over: Partial<CloseInput> = {}): CloseInput => ({
    toleranceCents: 1000,
    pos: { scratchSalesCents: 1000, onlineSalesCents: 0, payoutsCents: 0, cashSalesCents: 10000, beginningTillCents: 5000 },
    bins: [{ binNo: 1, priceCents: 500, lastTicket: 10, nowTicket: 8 }],
    safeDrops: [],
    countedDrawerCents: 15000,
    cartons: [],
    ...over,
  });
  it("reports what was counted, with no over/short", () => {
    const r = computeClose(minimal({ pos: null }));
    expect(r.hasPos).toBe(false);
    expect(r.balanced).toBe(true);
    expect(r.lotteryOverShortCents).toBe(0);
    expect(r.cashOverShortCents).toBe(0);
    expect(r.headline).toMatch(/^Scratch sold \$/);
    expect(r.checks.find((c) => c.key === "online")).toBeUndefined();
    expect(r.checks.find((c) => c.key === "cash")?.status).toBe("info");
  });
});
