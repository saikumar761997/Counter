import { describe, expect, it } from "vitest";
import { candidates, dayGaps, dayRoster, overlaps, shiftForClockIn, weekMinutes, type ScheduleData } from "@/lib/schedule";

const open = { id: "o", store_id: "pages", name: "Opening", starts_at: "06:00:00", ends_at: "14:00:00", needed: 1, sort: 0 };
const close = { id: "c", store_id: "pages", name: "Closing", starts_at: "14:00:00", ends_at: "22:00:00", needed: 2, sort: 1 };
const derryOpen = { id: "d", store_id: "derry", name: "Opening", starts_at: "06:00:00", ends_at: "14:00:00", needed: 1, sort: 0 };

// Dec 12 2026 is a Saturday (weekday 5).
const SAT = "2026-12-12";
const data: ScheduleData = {
  shifts: [open, close, derryOpen],
  assignments: [
    { id: "1", shift_id: "o", user_id: "ashok", weekday: 5 },
    { id: "2", shift_id: "c", user_id: "maria", weekday: 5 },
    { id: "3", shift_id: "d", user_id: "kumar", weekday: 5 },
    { id: "4", shift_id: "d", user_id: "jenny", weekday: 5 },
  ],
  changes: [
    { id: "x", shift_id: "c", user_id: "dave", day: SAT, kind: "add" },
    { id: "y", shift_id: "d", user_id: "jenny", day: SAT, kind: "remove" },
  ],
  leaves: [{ id: "l", user_id: "maria", first_day: "2026-12-11", last_day: "2026-12-13", note: null }],
};

describe("dayRoster", () => {
  it("pattern + adds - removes, leave leaves a gap", () => {
    const r = dayRoster(SAT, data);
    const c = r.find((x) => x.shift.id === "c")!;
    expect(c.people.map((p) => [p.user_id, p.onLeave, p.oneDay])).toEqual([
      ["maria", true, false],
      ["dave", false, true],
    ]);
    expect(c.gaps).toBe(1); // needs 2, Maria on leave
    expect(r.find((x) => x.shift.id === "d")!.people.map((p) => p.user_id)).toEqual(["kumar"]);
    expect(dayGaps(SAT, data)).toBe(1);
  });
  it("a different weekday uses its own pattern", () => {
    expect(dayGaps("2026-12-13", data)).toBe(4); // Sunday: nobody anywhere, needs 1+2+1
  });
});

describe("overlaps", () => {
  it("back-to-back shifts don't clash; overnight does", () => {
    expect(overlaps(open, close)).toBe(false);
    expect(overlaps({ starts_at: "22:00:00", ends_at: "06:00:00" }, { starts_at: "05:00:00", ends_at: "23:00:00" })).toBe(true);
  });
});

describe("candidates", () => {
  it("free people first, busy and leave last, overtime flagged", () => {
    const roster = dayRoster(SAT, data);
    const people = [
      { id: "ashok", name: "Ashok", stores: new Set(["pages"]) },
      { id: "kumar", name: "Kumar", stores: new Set(["derry"]) },
      { id: "maria", name: "Maria", stores: new Set(["pages"]) },
      { id: "tom", name: "Tom", stores: new Set(["pages"]) },
      { id: "zed", name: "Zed", stores: new Set(["derry"]) },
    ];
    const week = new Map([["tom", 39 * 60], ["zed", 10 * 60]]);
    const list = candidates(open, SAT, roster, people, week, data.leaves, new Map([["derry", "Derry"], ["pages", "Pages"]]));
    expect(list.map((c) => [c.name, c.status])).toEqual([
      ["Zed", "free"],
      ["Tom", "free"],
      ["Kumar", "busy"],
      ["Maria", "leave"],
    ]);
    expect(list[0].best).toBe(true);
    expect(list[1].overtime).toBe(true);
    expect(list[2].why).toBe("Derry Opening");
  });
  it("week minutes skip leave days", () => {
    expect(weekMinutes("2026-12-07", data).get("maria")).toBeUndefined();
    expect(weekMinutes("2026-12-07", data).get("dave")).toBe(480);
  });
});

describe("clock-ins cover shifts", () => {
  const DAY = "2026-12-10";
  const bare: ScheduleData = { shifts: [open, close], assignments: [], changes: [], leaves: [] };
  const at = (user_id: string, min: number, store_id = "pages", day = DAY) => ({ user_id, store_id, clock_in: `${day}T19:00:00Z`, day, min });

  it("someone clocked in at 2 PM covers the closing shift, not opening", () => {
    const r = dayRoster(DAY, { ...bare, clockIns: [at("kumar", 14 * 60)] });
    expect(r.find((x) => x.shift.id === "c")!.people.map((p) => p.user_id)).toEqual(["kumar"]);
    expect(r.find((x) => x.shift.id === "c")!.people[0].clockedIn).toBeTruthy();
    expect(r.find((x) => x.shift.id === "o")!.gaps).toBe(1);
  });

  it("early clock-in counts for the shift about to start; nearest start wins", () => {
    expect(shiftForClockIn([open, close], { store_id: "pages", min: 13 * 60 + 30 })?.id).toBe("c");
    expect(shiftForClockIn([open, close], { store_id: "pages", min: 5 * 60 + 15 })?.id).toBe("o");
    expect(shiftForClockIn([open, close], { store_id: "pages", min: 4 * 60 })).toBeNull();
    expect(shiftForClockIn([open, close], { store_id: "derry", min: 14 * 60 })).toBeNull();
  });

  it("a scheduled person who clocked in isn't counted twice, and other days are untouched", () => {
    const d: ScheduleData = { ...bare, assignments: [{ id: "a", shift_id: "o", user_id: "maria", weekday: 3 }], clockIns: [at("maria", 6 * 60 - 5), at("ashok", 6 * 60, "pages", "2026-12-11")] };
    const o = dayRoster(DAY, d).find((x) => x.shift.id === "o")!;
    expect(o.people).toHaveLength(1);
    expect(o.people[0]).toMatchObject({ user_id: "maria", weekly: true });
    expect(o.people[0].clockedIn).toBeTruthy();
    expect(dayGaps(DAY, d)).toBe(2);
  });
});
