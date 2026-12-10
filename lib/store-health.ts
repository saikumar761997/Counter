// How each store is doing, in one place: the Stores tab cards and the top of a store's page.
// Pure: the loader in store-snapshot.ts gathers the facts.
import { formatCents } from "./money";

export type TodayShift = {
  id: string;
  name: string;
  times: string;
  /** Minutes after midnight the shift starts, for "tonight" = the last shift of the day. */
  startMin: number;
  /** Already finished: a gap in it doesn't matter any more. */
  over: boolean;
  people: { id: string; name: string; onLeave: boolean }[];
  gaps: number;
};

export type StoreFacts = {
  id: string;
  name: string;
  onShift: { entryId: string; userId: string; name: string; clockIn: string }[];
  /** Step label while a close is in progress. */
  closingStep: string | null;
  today: TodayShift[];
  /** Gaps on the next six days (today not included). */
  weekGaps: { day: string; gaps: number }[];
  lastClose: {
    id: string;
    businessDate: string;
    balanced: boolean;
    overShortCents: number | null;
    scratchCents: number;
    submittedAt: string;
    submittedBy: string | null;
    flags: number;
  } | null;
  /** The business date that counts as "last night" right now. */
  lastNightDate: string;
  /** Clean (balanced, no flags) closes, newest first. */
  recent: boolean[];
  openRequests: number;
  urgentRequests: { id: string; body: string }[];
  lowCartons: { name: string; remaining: number }[];
  emptyBins: number[];
  almostOutBins: number[];
  activePacks: number;
  longShift: { name: string; ms: number } | null;
  notOpened: boolean;
};

export type Tone = "red" | "amber";
export type StoreNeed = { key: string; tone: Tone; title: string; sub?: string; action?: { label: string; href: string } };
export type Stat = { label: string; value: string; tone: "ok" | "red" | "amber" | "plain" };

export type StoreHealth = {
  needs: StoreNeed[];
  tone: Tone | "ok";
  status: { text: string; tone: "ok" | "blue" | "plain" };
  tonight: Stat;
  lastNight: Stat;
  requests: Stat;
  lowStock: Stat;
  streak: number;
};

const first = (n: string) => n.split(" ")[0];

export function cleanStreak(recent: boolean[]): number {
  let n = 0;
  for (const clean of recent) {
    if (!clean) break;
    n++;
  }
  return n;
}

/** The shift that closes the store today: the one that starts last. */
export function tonightShift(today: TodayShift[]): TodayShift | undefined {
  return [...today].sort((a, b) => b.startMin - a.startMin)[0];
}

export function storeHealth(f: StoreFacts, hrefs: { fill: (day?: string) => string; closes: string; requests: string }): StoreHealth {
  const needs: StoreNeed[] = [];
  const tonight = tonightShift(f.today);

  // Gaps still to come today. The closing shift reads as "Tonight's close".
  for (const s of f.today) {
    if (s.over || s.gaps === 0) continue;
    const out = s.people.filter((p) => p.onLeave).map((p) => first(p.name));
    const isTonight = s.id === tonight?.id && f.today.length > 1;
    needs.push({
      key: `gap-${s.id}`,
      tone: "red",
      title: isTonight ? `Tonight's close has nobody` : `${s.name} today has nobody`,
      sub: `${s.times}${out.length ? ` · ${out.join(", ")} off` : ""}${s.gaps > 1 ? ` · needs ${s.gaps}` : ""}`,
      action: { label: "Fill", href: hrefs.fill() },
    });
  }

  const lc = f.lastClose;
  if (lc && !lc.balanced) {
    const amt = lc.overShortCents ?? 0;
    needs.push({
      key: "short",
      tone: "red",
      title: `Last close ${amt < 0 ? "short" : "over"} ${formatCents(Math.abs(amt))}`,
      sub: lc.flags ? `${lc.flags} thing${lc.flags > 1 ? "s" : ""} to check` : undefined,
      action: { label: "Look", href: hrefs.closes },
    });
  } else if (lc && lc.flags) {
    needs.push({ key: "flags", tone: "amber", title: `${lc.flags} thing${lc.flags > 1 ? "s" : ""} to check from the last close`, action: { label: "Look", href: hrefs.closes } });
  }

  for (const m of f.urgentRequests) {
    const text = m.body.trim().replace(/\s+/g, " ");
    needs.push({
      key: `msg-${m.id}`,
      tone: "red",
      title: `Something's broken`,
      sub: `“${text.length > 50 ? `${text.slice(0, 47)}…` : text}”`,
      action: { label: "Open", href: hrefs.requests },
    });
  }

  if (f.notOpened) needs.push({ key: "open", tone: "amber", title: "Hasn't opened yet", sub: "Nobody clocked in" });
  if (f.longShift) {
    const h = Math.floor(f.longShift.ms / 3_600_000);
    needs.push({ key: "long", tone: "amber", title: `${first(f.longShift.name)} clocked in ${h}h`, sub: "Forgot to clock out?", action: { label: "Fix", href: "/now" } });
  }

  const later = f.weekGaps.filter((d) => d.gaps > 0);
  const laterTotal = later.reduce((n, d) => n + d.gaps, 0);
  if (laterTotal) {
    needs.push({
      key: "week",
      tone: "amber",
      title: `${laterTotal} ${laterTotal === 1 ? "shift needs" : "shifts need"} someone this week`,
      sub: `First: ${new Date(`${later[0].day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}`,
      action: { label: "Fill", href: hrefs.fill(later[0].day) },
    });
  }

  needs.sort((a, b) => Number(a.tone === "amber") - Number(b.tone === "amber"));

  const status = f.closingStep
    ? { text: `Closing · ${f.closingStep}`, tone: "blue" as const }
    : f.onShift.length
      ? { text: "Open", tone: "ok" as const }
      : lc && lc.businessDate > f.lastNightDate
        ? { text: "Closed", tone: "plain" as const }
        : { text: "No one on", tone: "plain" as const };

  const tonightStat: Stat = !tonight
    ? { label: "Tonight", value: "No shifts set", tone: "plain" }
    : tonight.gaps > 0 && !tonight.over
      ? { label: "Tonight", value: "Nobody yet", tone: "red" }
      : {
          label: "Tonight",
          value: `✓ ${tonight.people.filter((p) => !p.onLeave).map((p) => first(p.name)).join(", ") || "Covered"}`,
          tone: "ok",
        };

  const lastNight: Stat =
    !lc || lc.businessDate < f.lastNightDate
      ? { label: "Last night", value: "No close", tone: "plain" }
      : !lc.balanced
        ? { label: "Last night", value: `${formatCents(lc.overShortCents ?? 0)}`, tone: "red" }
        : lc.flags
          ? { label: "Last night", value: `${lc.flags} to check`, tone: "amber" }
          : { label: "Last night", value: "✓ Clean", tone: "ok" };

  const requests: Stat = { label: "Requests", value: f.openRequests ? `${f.openRequests} open` : "0", tone: f.openRequests ? "amber" : "plain" };
  const lowCount = f.lowCartons.length + f.emptyBins.length;
  const lowStock: Stat = { label: "Low stock", value: lowCount ? `${lowCount} item${lowCount > 1 ? "s" : ""}` : "—", tone: lowCount ? "amber" : "plain" };

  return {
    needs,
    tone: needs.some((n) => n.tone === "red") ? "red" : needs.length ? "amber" : "ok",
    status,
    tonight: tonightStat,
    lastNight,
    requests,
    lowStock,
    streak: cleanStreak(f.recent),
  };
}

/** Stores that need you first (red, then amber), then the rest in their usual order. */
export function sortByHealth<T extends { health: StoreHealth }>(rows: T[]): T[] {
  const rank = { red: 0, amber: 1, ok: 2 } as const;
  return rows.map((r, i) => ({ r, i })).sort((a, b) => rank[a.r.health.tone] - rank[b.r.health.tone] || a.i - b.i).map((x) => x.r);
}
