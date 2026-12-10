import { describe, expect, it } from "vitest";
import { cleanStreak, sortByHealth, storeHealth, type StoreFacts } from "@/lib/store-health";

const hrefs = { fill: (d?: string) => `/fill${d ? `?day=${d}` : ""}`, closes: "/closes", requests: "/req" };
const base: StoreFacts = {
  id: "s1",
  name: "Pages",
  onShift: [{ entryId: "e1", userId: "u1", name: "Ashok K", clockIn: "2026-12-10T11:00:00Z" }],
  closingStep: null,
  today: [
    { id: "open", name: "Opening", times: "6a–2p", startMin: 360, over: true, people: [{ id: "u1", name: "Ashok K", onLeave: false }], gaps: 0 },
    { id: "close", name: "Closing", times: "2p–10p", startMin: 840, over: false, people: [{ id: "u2", name: "Maria J", onLeave: false }], gaps: 0 },
  ],
  weekGaps: [],
  lastClose: { id: "c1", businessDate: "2026-12-09", balanced: true, overShortCents: null, scratchCents: 118600, submittedAt: "2026-12-10T03:14:00Z", submittedBy: "u2", flags: 0 },
  lastNightDate: "2026-12-09",
  recent: [true, true, true, false, true],
  openRequests: 0,
  urgentRequests: [],
  lowCartons: [],
  emptyBins: [],
  almostOutBins: [],
  activePacks: 30,
  longShift: null,
  notOpened: false,
};

describe("storeHealth", () => {
  it("is fine when tonight is covered and last night was clean", () => {
    const h = storeHealth(base, hrefs);
    expect(h.tone).toBe("ok");
    expect(h.tonight).toMatchObject({ value: "✓ Maria", tone: "ok" });
    expect(h.lastNight).toMatchObject({ value: "✓ Clean", tone: "ok" });
    expect(h.streak).toBe(3);
  });

  it("puts an uncovered close first, with a Fill button", () => {
    const f = { ...base, today: base.today.map((s) => (s.id === "close" ? { ...s, people: [{ id: "u2", name: "Maria J", onLeave: true }], gaps: 1 } : s)), weekGaps: [{ day: "2026-12-12", gaps: 2 }] };
    const h = storeHealth(f, hrefs);
    expect(h.tone).toBe("red");
    expect(h.needs[0]).toMatchObject({ title: "Tonight's close has nobody", action: { label: "Fill", href: "/fill" } });
    expect(h.needs[0].sub).toContain("Maria off");
    expect(h.needs.at(-1)).toMatchObject({ tone: "amber", title: "2 shifts need someone this week", action: { href: "/fill?day=2026-12-12" } });
    expect(h.tonight.tone).toBe("red");
  });

  it("ignores a gap in a shift that is already over", () => {
    const f = { ...base, today: base.today.map((s) => (s.id === "open" ? { ...s, people: [], gaps: 1 } : s)) };
    expect(storeHealth(f, hrefs).needs).toHaveLength(0);
  });

  it("flags a short close and an old close", () => {
    const short = storeHealth({ ...base, lastClose: { ...base.lastClose!, balanced: false, overShortCents: -2000 } }, hrefs);
    expect(short.needs[0].title).toBe("Last close short $20.00");
    expect(short.lastNight.tone).toBe("red");
    const old = storeHealth({ ...base, lastClose: { ...base.lastClose!, businessDate: "2026-12-07" } }, hrefs);
    expect(old.lastNight.value).toBe("No close");
  });

  it("sorts stores that need you to the top, keeping order otherwise", () => {
    const rows = [
      { n: "a", health: storeHealth(base, hrefs) },
      { n: "b", health: storeHealth({ ...base, notOpened: true }, hrefs) },
      { n: "c", health: storeHealth({ ...base, urgentRequests: [{ id: "m", body: "Freezer down" }] }, hrefs) },
    ];
    expect(sortByHealth(rows).map((r) => r.n)).toEqual(["c", "b", "a"]);
  });

  it("counts clean closes in a row", () => {
    expect(cleanStreak([])).toBe(0);
    expect(cleanStreak([false, true])).toBe(0);
    expect(cleanStreak([true, true, false])).toBe(2);
  });
});
