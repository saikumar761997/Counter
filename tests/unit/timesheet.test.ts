import { describe, expect, it } from "vitest";
import { entryHours, isLongShift } from "@/lib/timesheet";

const now = new Date("2026-12-08T12:00:00Z");

describe("timesheet", () => {
  it("counts closed and open shifts", () => {
    expect(entryHours({ clock_in: "2026-12-07T20:00:00Z", clock_out: "2026-12-08T04:15:00Z" }, now)).toBe(8.3);
    expect(entryHours({ clock_in: "2026-12-08T09:00:00Z", clock_out: null }, now)).toBe(3);
  });
  it("flags shifts over 12 hours, including forgotten clock-outs", () => {
    expect(isLongShift({ clock_in: "2026-12-07T08:00:00Z", clock_out: "2026-12-07T20:00:00Z" }, now)).toBe(false);
    expect(isLongShift({ clock_in: "2026-12-07T08:00:00Z", clock_out: "2026-12-07T20:01:00Z" }, now)).toBe(true);
    expect(isLongShift({ clock_in: "2026-12-07T20:00:00Z", clock_out: null }, now)).toBe(true);
  });
});
