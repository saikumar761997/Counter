import { describe, expect, it } from "vitest";
import { hoursWorked, sortCards, tonightBusinessDate, weekStartIso, type StoreCardData } from "@/lib/tonight";

describe("tonight helpers", () => {
  it("before 5 AM counts as the previous business day", () => {
    expect(tonightBusinessDate(new Date("2026-12-08T06:30:00Z"))).toBe("2026-12-07"); // 1:30 AM EST
    expect(tonightBusinessDate(new Date("2026-12-08T23:00:00Z"))).toBe("2026-12-08"); // 6 PM EST
  });

  it("week starts Monday midnight New York time", () => {
    // Tue Dec 8 2026 -> Mon Dec 7 00:00 EST = 05:00 UTC
    expect(weekStartIso(new Date("2026-12-08T23:00:00Z"))).toBe("2026-12-07T05:00:00.000Z");
    // Summer: Wed Jul 8 2026 -> Mon Jul 6 00:00 EDT = 04:00 UTC
    expect(weekStartIso(new Date("2026-07-08T15:00:00Z"))).toBe("2026-07-06T04:00:00.000Z");
  });

  it("red stores sort first", () => {
    const card = (name: string, status: StoreCardData["status"]): StoreCardData => ({
      storeId: name, name, number: null, status, closes: 0, overShortCents: 0, openFlags: 0, hoursThisWeek: 0, draftOpen: false,
    });
    expect(sortCards([card("A", "green"), card("B", "waiting"), card("C", "red")]).map((c) => c.name)).toEqual(["C", "B", "A"]);
  });

  it("hours count only time inside the week, open shifts up to now", () => {
    const now = new Date("2026-12-08T20:00:00Z");
    expect(
      hoursWorked(
        [
          { clock_in: "2026-12-07T03:00:00Z", clock_out: "2026-12-07T07:00:00Z" }, // 2h after week start (05:00)
          { clock_in: "2026-12-08T12:00:00Z", clock_out: null }, // 8h open
        ],
        "2026-12-07T05:00:00Z",
        now,
      ),
    ).toBe(10);
  });
});
