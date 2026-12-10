import { describe, expect, it } from "vitest";
import { addDays, payCents, periodFor, shiftLabel, shiftMinutes, splitOvertime, toCsv, weekdayOf } from "@/lib/pay";

const ANCHOR = "2026-12-07"; // a Monday

describe("periodFor", () => {
  it("weekly period around a day", () => {
    const p = periodFor("2026-12-10", ANCHOR, "weekly");
    expect(p).toMatchObject({ start: "2026-12-07", end: "2026-12-14", weeks: ["2026-12-07"] });
  });
  it("biweekly before and after the anchor", () => {
    expect(periodFor("2026-12-20", ANCHOR, "biweekly")).toMatchObject({ start: "2026-12-07", end: "2026-12-21", weeks: ["2026-12-07", "2026-12-14"] });
    expect(periodFor("2026-12-06", ANCHOR, "biweekly").start).toBe("2026-11-23");
  });
  it("addDays crosses months", () => expect(addDays("2026-12-30", 3)).toBe("2027-01-02"));
});

// 10-hour shift starting 6 AM NY (11:00Z in December) on a given day.
const shift = (day: string, hours = 10) => {
  const start = new Date(`${day}T11:00:00Z`);
  return { clock_in: start.toISOString(), clock_out: new Date(start.getTime() + hours * 3_600_000).toISOString() };
};

describe("splitOvertime", () => {
  it("over 40 in a week is overtime", () => {
    const entries = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"].map((d) => shift(d));
    const t = splitOvertime(entries, periodFor("2026-12-07", ANCHOR, "weekly"));
    expect(t).toEqual({ regMin: 2400, otMin: 600, totalMin: 3000 });
  });
  it("biweekly counts overtime per week, not per period", () => {
    const entries = [...["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"].map((d) => shift(d)), shift("2026-12-15", 8)];
    const t = splitOvertime(entries, periodFor("2026-12-07", ANCHOR, "biweekly"));
    expect(t).toEqual({ regMin: 2400 + 480, otMin: 600, totalMin: 3480 });
  });
  it("ignores shifts outside the period", () => {
    const t = splitOvertime([shift("2026-12-06"), shift("2026-12-14")], periodFor("2026-12-07", ANCHOR, "weekly"));
    expect(t.totalMin).toBe(0);
  });
});

describe("payCents", () => {
  it("regular plus 1.5x overtime", () => {
    // 40h at $15 = $600, 10h OT at $22.50 = $225
    expect(payCents({ regMin: 2400, otMin: 600, totalMin: 3000 }, 1500)).toBe(82500);
  });
  it("rounds to the cent", () => expect(payCents({ regMin: 7, otMin: 0, totalMin: 7 }, 1525)).toBe(178));
});

describe("shifts", () => {
  it("labels and overnight minutes", () => {
    expect(shiftLabel({ starts_at: "06:00:00", ends_at: "14:30:00" })).toBe("6a–2:30p");
    expect(shiftMinutes({ starts_at: "22:00:00", ends_at: "06:00:00" })).toBe(480);
    expect(weekdayOf("2026-12-13")).toBe(6);
  });
  it("csv quotes commas", () => expect(toCsv([["a,b", 1]])).toBe('"a,b",1\r\n'));
});

import { shortStoreName, storeColors } from "@/lib/store-colors";
describe("store colors", () => {
  it("short names use the last word", () => {
    expect(shortStoreName("Heavens gas mamoth")).toBe("Mamoth");
    expect(shortStoreName("Derry")).toBe("Derry");
  });
  it("colors follow store number", () => {
    const c = storeColors([
      { id: "b", number: "2", name: "Pages" },
      { id: "a", number: "1", name: "Derry" },
    ]);
    expect(c.get("a")!.dot).toBe("#4f46e5");
    expect(c.get("b")!.dot).toBe("#0e9384");
  });
});
