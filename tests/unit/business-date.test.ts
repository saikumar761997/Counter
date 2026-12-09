import { describe, expect, it } from "vitest";
import { businessDate, formatDay, formatTime, hoursBetween, localToIso } from "@/lib/business-date";

describe("businessDate (America/New_York)", () => {
  it("a shift that starts Dec 7 at 3 PM and ends after midnight belongs to Dec 7", () => {
    expect(businessDate("2026-12-07T20:00:00Z")).toBe("2026-12-07"); // 3:00 PM EST
  });
  it("uses New York time, not UTC: 9 PM Dec 7 EST is 02:00 UTC Dec 8", () => {
    expect(businessDate("2026-12-08T02:00:00Z")).toBe("2026-12-07");
  });
  it("handles daylight time", () => {
    expect(businessDate("2026-07-04T03:30:00Z")).toBe("2026-07-03"); // 11:30 PM EDT
  });
  it("hoursBetween", () => {
    expect(hoursBetween("2026-12-07T20:00:00Z", "2026-12-08T10:30:00Z")).toBe(14.5);
  });
});

describe("localToIso", () => {
  it("converts NY wall time in winter and summer", () => {
    expect(localToIso("2026-12-07", "21:30")).toBe("2026-12-08T02:30:00.000Z");
    expect(localToIso("2026-07-04", "06:00")).toBe("2026-07-04T10:00:00.000Z");
  });
  it("rejects junk", () => {
    expect(localToIso("2026-12-07", "25:00")).toBeNull();
    expect(localToIso("12/07/2026", "09:00")).toBeNull();
  });
  it("formats", () => {
    expect(formatTime("2026-12-08T02:30:00.000Z")).toBe("9:30 PM");
    expect(formatDay("2026-12-07")).toBe("Mon, Dec 7");
  });
});
