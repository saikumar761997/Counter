import { describe, expect, it } from "vitest";
import { businessDate, hoursBetween } from "@/lib/business-date";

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
