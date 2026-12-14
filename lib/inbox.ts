import "server-only";
// The owner's Today inbox: every problem across the stores as one card, with its fix on the card.
import { createClient } from "./supabase/server";
import { canManageEmployee, type Store } from "./data";
import type { Profile } from "./auth";
import { formatDay, formatTime } from "./business-date";
import { addDays, shiftLabel } from "./pay";
import { candidates, coverText, dayRoster, weekMinutes, type StoreShift } from "./schedule";
import { storesByPerson } from "./schedule-data";
import { displayPhone, buildPayRows, getPaySettings, listEntries, listRates } from "./people";
import { periodFor } from "./pay";
import { BIG_EDIT_MINUTES, duration, nyHour } from "./now";
import { shortStoreName, storeColors } from "./store-colors";
import { loadSnapshot, type Snapshot } from "./store-snapshot";
import { storeHealth, tonightShift, type StoreHealth } from "./store-health";
import { formatCents } from "./money";

export type InboxAction =
  | { kind: "link"; label: string; href: string; style?: "primary" | "red" | "green" | "plain" }
  | { kind: "done"; label: string; messageId: string }
  | { kind: "edit"; label: string; entryId: string; decision: "ok" | "undo"; style?: "primary" | "plain" }
  | { kind: "clockout"; label: string; entryId: string; date: string; time: string };

export type InboxItem = {
  key: string;
  tone: "red" | "amber" | "blue";
  storeId: string;
  storeName: string;
  dot: string;
  context: string;
  when?: string;
  title: string;
  why?: string;
  photo?: string | null;
  /** The best person to fill a gap: one tap texts them. */
  who?: { id: string; name: string; sub: string; ask: string | null; call: string | null };
  actions: InboxAction[];
  /** Swiping right on a request marks it done; on anything else it hides the card. */
  swipeDone?: { messageId: string };
};

export type Briefing = {
  date: string;
  closed: number;
  stores: number;
  clean: number;
  scratchCents: number;
  lastAt: string | null;
  rows: { storeId: string; name: string; dot: string; who: string; at: string | null; status: "clean" | "check" | "short" | "none"; note: string }[];
};

export type StripStore = { id: string; name: string; dot: string; tone: "red" | "amber" | "ok"; who: string; whoId: string | null };

export type Payday = { key: string; label: string; hours: number; payCents: number | null; missingRates: number };

export type Inbox = {
  items: InboxItem[];
  strip: StripStore[];
  briefing: Briefing | null;
  payday: Payday | null;
  kpis: { scratchCents: number; bestStreak: { name: string; n: number } | null; covered: number; withShifts: number };
  snap: Snapshot;
  health: Map<string, StoreHealth>;
};

const RANK = { red: 0, amber: 1, blue: 2 } as const;

function smsHref(phone: string, body: string): string {
  return `sms:${phone}?&body=${encodeURIComponent(body)}`;
}
function nyClock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}
function nyDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));
}

export async function loadInbox(me: Profile, stores: Store[], allStores: Store[], managed: Set<string>, now: Date): Promise<Inbox> {
  const supabase = await createClient();
  const snap = await loadSnapshot(stores, now);
  const colors = storeColors(allStores);
  const dotOf = (id: string) => colors.get(id)?.dot ?? "#98a2b3";
  const nameOf = (id: string) => shortStoreName(stores.find((s) => s.id === id)?.name ?? "Store");
  const empBy = new Map(snap.employees.map((e) => [e.id, e]));
  const first = (id: string | null | undefined) => (id ? (snap.personName.get(id) ?? "Someone").split(" ")[0] : "Someone");
  const ids = stores.map((s) => s.id);

  const [hiddenRes, editsRes] = await Promise.all([
    supabase.from("inbox_hidden").select("item_key").gt("until", now.toISOString()),
    ids.length
      ? supabase
          .from("time_entries")
          .select("id, user_id, store_id, clock_in, clock_out, added_by_employee, edit_minutes, edited_by")
          .in("store_id", ids)
          .gt("edit_minutes", BIG_EDIT_MINUTES)
          .is("edit_seen_at", null)
      : { data: [] as never[] },
  ]);
  const hidden = new Set(((hiddenRes.data ?? []) as { item_key: string }[]).map((r) => r.item_key));

  // Who could fill a gap today: the same ranking as the Fill sheet.
  const schedulable = snap.employees.filter((e) => e.active && (canManageEmployee(me, e, managed) || (e.id === me.id && me.role === "owner")));
  const knows = await storesByPerson(schedulable);
  const people = schedulable.map((e) => ({ id: e.id, name: e.full_name, stores: knows.get(e.id) ?? new Set<string>() }));
  const roster = dayRoster(snap.today, snap.sched);
  const week = weekMinutes(addDays(snap.today, -((new Date(`${snap.today}T12:00:00Z`).getUTCDay() + 6) % 7)), snap.sched);
  const shortNames = new Map(allStores.map((s) => [s.id, shortStoreName(s.name)]));

  const items: InboxItem[] = [];
  const weekGaps: { storeId: string; name: string; total: number; first: string }[] = [];
  const health = new Map<string, StoreHealth>();
  for (const f of snap.facts) {
    const sid = f.id;
    const base = { storeId: sid, storeName: nameOf(sid), dot: dotOf(sid) };
    const h = storeHealth(f, { fill: (d) => `/stores/${sid}/week${d ? `?day=${d}` : ""}`, closes: `/stores/${sid}/closes`, requests: `/messages?store=${sid}` });
    health.set(sid, h);
    const tonight = tonightShift(f.today);

    // Gaps still ahead today, with the best person to ask.
    for (const s of f.today) {
      if (s.over || s.gaps === 0) continue;
      const shift = snap.sched.shifts.find((x) => x.id === s.id) as StoreShift;
      const best = candidates(shift, snap.today, roster, people, week, snap.sched.leaves, shortNames).find((c) => c.status === "free");
      const out = s.people.filter((p) => p.onLeave).map((p) => p.name.split(" ")[0]);
      const isTonight = s.id === tonight?.id && f.today.length > 1;
      const phone = best ? displayPhone(empBy.get(best.id) ?? { phone: null })?.e164 : undefined;
      items.push({
        ...base,
        key: `gap-${s.id}-${snap.today}`,
        tone: "red",
        context: `${base.storeName} · ${isTonight ? "tonight" : "today"} ${s.times}`,
        when: "gap",
        title: isTonight ? "Nobody on tonight's close" : `Nobody on ${s.name.toLowerCase()} today`,
        why: `${out.length ? `${out.join(", ")} is off. ` : ""}${best ? "Best fit:" : "Nobody free. Find someone:"}`,
        who: best
          ? {
              id: best.id,
              name: best.name,
              sub: [best.why, best.knowsStore ? "knows this store" : null, `${Math.round(best.weekMin / 60)}h this week`].filter(Boolean).join(" · "),
              ask: phone ? smsHref(phone, coverText(best.name.split(" ")[0], base.storeName, shift.name, "today", shiftLabel(shift))) : null,
              call: phone ? `tel:${phone}` : null,
            }
          : undefined,
        actions: [{ kind: "link", label: best ? "Someone else" : "Find someone", href: `/stores/${sid}/week?day=${snap.today}`, style: best ? "plain" : "primary" }],
      });
    }

    const lc = f.lastClose;
    if (lc && (!lc.balanced || lc.flags)) {
      const amt = lc.overShortCents ?? 0;
      items.push({
        ...base,
        key: `close-${lc.id}-${lc.flags}`,
        tone: lc.balanced ? "amber" : "red",
        context: `${base.storeName} · ${lc.businessDate === f.lastNightDate ? "last night" : formatDay(lc.businessDate)}`,
        when: first(lc.submittedBy),
        title: lc.balanced ? `${lc.flags} thing${lc.flags > 1 ? "s" : ""} to check from the close` : `${amt < 0 ? "Short" : "Over"} ${formatCents(Math.abs(amt))} at close`,
        why: "Usually a typo or a pack that needs a recount.",
        actions: [{ kind: "link", label: "See close", href: `/stores/${sid}/closes`, style: "primary" }],
      });
    }

    if (f.notOpened) {
      const opener = f.today.slice().sort((a, b) => a.startMin - b.startMin)[0]?.people.find((p) => !p.onLeave);
      const phone = opener ? displayPhone(empBy.get(opener.id) ?? { phone: null })?.e164 : undefined;
      items.push({
        ...base,
        key: `open-${sid}-${snap.today}`,
        tone: "amber",
        context: `${base.storeName} · opening`,
        title: `${base.storeName} hasn't opened yet`,
        why: opener ? `${opener.name.split(" ")[0]} is scheduled. Nobody clocked in.` : "Nobody clocked in.",
        actions: phone
          ? [
              { kind: "link", label: `Call ${opener!.name.split(" ")[0]}`, href: `tel:${phone}`, style: "primary" },
              { kind: "link", label: "Text", href: smsHref(phone, `Hi ${opener!.name.split(" ")[0]}, are you on your way to ${base.storeName}?`) },
            ]
          : [{ kind: "link", label: "Open store", href: `/stores/${sid}`, style: "primary" }],
      });
    }

    for (const p of f.onShift) {
      const ms = now.getTime() - new Date(p.clockIn).getTime();
      if (ms <= 12 * 3_600_000) continue;
      const out = lc && lc.submittedAt > p.clockIn ? lc.submittedAt : now.toISOString();
      items.push({
        ...base,
        key: `long-${p.entryId}`,
        tone: "amber",
        context: `${base.storeName} · ${p.name.split(" ")[0]}`,
        when: duration(ms),
        title: `${p.name.split(" ")[0]} is still clocked in`,
        why: `Since ${formatDay(p.clockIn)} ${formatTime(p.clockIn)}. Forgot to clock out?`,
        actions: [
          { kind: "clockout", label: `Clock out at ${formatTime(out)}`, entryId: p.entryId, date: nyDate(out), time: nyClock(out) },
        ],
      });
    }

    const laterTotal = f.weekGaps.reduce((n, d) => n + d.gaps, 0);
    if (laterTotal) weekGaps.push({ storeId: sid, name: base.storeName, total: laterTotal, first: f.weekGaps.find((d) => d.gaps > 0)!.day });

    const low = [...f.lowCartons.map((c) => `${c.name} ${c.remaining}`), ...(f.emptyBins.length ? [`bin${f.emptyBins.length > 1 ? "s" : ""} ${f.emptyBins.slice(0, 4).join(", ")} empty`] : [])];
    if (low.length) {
      items.push({
        ...base,
        key: `stock-${sid}-${lc?.id ?? "none"}-${f.emptyBins.join(".")}`,
        tone: "blue",
        context: `${base.storeName} · stock`,
        title: "Running low",
        why: low.slice(0, 4).join(" · "),
        actions: [{ kind: "link", label: "See stock", href: `/stock?store=${sid}` }],
      });
    }
  }

  // Gaps later this week: one card for the whole chain, not one per store.
  if (weekGaps.length) {
    const total = weekGaps.reduce((n, g) => n + g.total, 0);
    const firstDay = weekGaps.map((g) => g.first).sort()[0];
    const one = weekGaps.length === 1 ? weekGaps[0] : null;
    items.push({
      storeId: one?.storeId ?? weekGaps[0].storeId,
      storeName: one?.name ?? "All stores",
      dot: one ? dotOf(one.storeId) : "#98a2b3",
      key: `week-${snap.today}-${weekGaps.map((g) => `${g.storeId.slice(-4)}${g.total}`).join("")}`,
      tone: "amber",
      context: `${one ? one.name : "All stores"} · rest of the week`,
      title: `${total} ${total === 1 ? "shift needs" : "shifts need"} someone`,
      why: one ? `First: ${formatDay(firstDay)}` : weekGaps.map((g) => `${g.name} ${g.total}`).join(" · "),
      actions: [
        {
          kind: "link",
          label: "Plan the week",
          href: one ? `/stores/${one.storeId}/week?day=${firstDay}` : `/settings/employees/shifts?day=${firstDay}`,
          style: "primary",
        },
      ],
    });
  }

  // Requests from the counter: open ones until someone taps Done.
  for (const m of snap.messages) {
    const text = m.body.trim().replace(/\s+/g, " ");
    items.push({
      storeId: m.store_id,
      storeName: nameOf(m.store_id),
      dot: dotOf(m.store_id),
      // A ★ "still needed" changes the key, so a snoozed or hidden request comes back.
      key: `msg-${m.id}-${m.bumps}`,
      tone: m.tags.includes("urgent") ? "red" : "blue",
      context: `${nameOf(m.store_id)} · ${first(m.author_id)}${m.bumps > 0 ? ` · ★ asked ${m.bumps + 1}×` : ""}`,
      when: nyDate(m.created_at) === snap.today ? formatTime(m.created_at) : `${new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(new Date(m.created_at))} ${formatTime(m.created_at)}`,
      title: `“${text.length > 80 ? `${text.slice(0, 77)}…` : text}”`,
      photo: m.photos[0]?.url ?? null,
      actions: [
        { kind: "link", label: "Reply", href: `/messages?store=${m.store_id}` },
        { kind: "done", label: "Done ✓", messageId: m.id },
      ],
      swipeDone: { messageId: m.id },
    });
  }

  // Big time edits by staff: an FYI with Looks fine / Undo.
  for (const e of ((editsRes.data ?? []) as { id: string; user_id: string; store_id: string; clock_in: string; clock_out: string | null; added_by_employee: boolean; edit_minutes: number; edited_by: string | null }[]).filter(
    (x) => x.edited_by === x.user_id,
  )) {
    items.push({
      storeId: e.store_id,
      storeName: nameOf(e.store_id),
      dot: dotOf(e.store_id),
      key: `edit-${e.id}`,
      tone: "blue",
      context: `${nameOf(e.store_id)} · ${first(e.user_id)}`,
      title: e.added_by_employee ? "Added a missed shift" : `Changed their time by ${duration(e.edit_minutes * 60_000)}`,
      why: `${formatDay(e.clock_in)}, ${formatTime(e.clock_in)} – ${e.clock_out ? formatTime(e.clock_out) : "now"}`,
      actions: [
        { kind: "edit", label: "Looks fine", entryId: e.id, decision: "ok", style: "primary" },
        { kind: "edit", label: "Undo", entryId: e.id, decision: "undo" },
      ],
    });
  }

  const visible = items.filter((i) => !hidden.has(i.key)).sort((a, b) => RANK[a.tone] - RANK[b.tone]);

  const strip: StripStore[] = snap.facts.map((f) => {
    const mine = visible.filter((i) => i.storeId === f.id);
    return {
      id: f.id,
      name: nameOf(f.id),
      dot: dotOf(f.id),
      tone: mine.some((i) => i.tone === "red") ? "red" : mine.some((i) => i.tone === "amber") ? "amber" : "ok",
      who: f.onShift[0]?.name.split(" ")[0] ?? "—",
      whoId: f.onShift[0]?.userId ?? null,
    };
  });

  // Morning briefing: last night, store by store.
  const hour = nyHour(now);
  let briefing: Briefing | null = null;
  if (hour >= 5 && hour < 12 && snap.facts.length) {
    const rows = snap.facts.map((f) => {
      const lc = f.lastClose && f.lastClose.businessDate >= f.lastNightDate ? f.lastClose : null;
      return {
        storeId: f.id,
        name: nameOf(f.id),
        dot: dotOf(f.id),
        who: lc ? first(lc.submittedBy) : "",
        at: lc?.submittedAt ?? null,
        status: (!lc ? "none" : !lc.balanced ? "short" : lc.flags ? "check" : "clean") as Briefing["rows"][number]["status"],
        note: !lc ? "No close" : !lc.balanced ? formatCents(lc.overShortCents ?? 0) : lc.flags ? `${lc.flags} to check` : formatCents(lc.scratchCents),
      };
    });
    const closed = rows.filter((r) => r.status !== "none");
    briefing = {
      date: snap.facts[0].lastNightDate,
      closed: closed.length,
      stores: rows.length,
      clean: rows.filter((r) => r.status === "clean").length,
      scratchCents: snap.facts.reduce((n, f) => n + (f.lastClose && f.lastClose.businessDate >= f.lastNightDate ? f.lastClose.scratchCents : 0), 0),
      lastAt: closed.map((r) => r.at!).sort().at(-1) ?? null,
      rows,
    };
  }

  // Payday: the period that ends today or ended in the last 2 days.
  let payday: Payday | null = null;
  try {
    const settings = await getPaySettings();
    const cur = periodFor(snap.today, settings.anchor, settings.kind);
    const prev = periodFor(addDays(cur.start, -1), settings.anchor, settings.kind);
    const period = snap.today === addDays(cur.end, -1) ? cur : snap.today <= addDays(cur.start, 1) ? prev : null;
    const key = period ? `payroll-${period.start}` : "";
    if (period && !hidden.has(key)) {
      const [entries, rates] = await Promise.all([listEntries(period.start, period.end), listRates()]);
      const rows = buildPayRows(snap.employees, entries, rates, period, now);
      payday = {
        key,
        label: `${formatDay(period.start)} – ${formatDay(addDays(period.end, -1))}`,
        hours: Math.round(rows.reduce((n, r) => n + r.totals.totalMin, 0) / 6) / 10,
        payCents: rows.some((r) => r.payCents != null) ? rows.reduce((n, r) => n + (r.payCents ?? 0), 0) : null,
        missingRates: rows.filter((r) => r.rateCents === null && r.totals.totalMin > 0).length,
      };
    }
  } catch {
    payday = null;
  }

  const streaks = snap.facts.map((f) => ({ name: nameOf(f.id), n: health.get(f.id)!.streak })).sort((a, b) => b.n - a.n);
  const withShifts = snap.facts.filter((f) => f.today.length > 0);
  return {
    items: visible,
    strip,
    briefing,
    payday,
    kpis: {
      scratchCents: snap.facts.reduce((n, f) => n + (f.lastClose && f.lastClose.businessDate >= f.lastNightDate ? f.lastClose.scratchCents : 0), 0),
      bestStreak: streaks[0] && streaks[0].n >= 2 ? streaks[0] : null,
      covered: withShifts.filter((f) => {
        const t = tonightShift(f.today);
        return t && t.gaps === 0;
      }).length,
      withShifts: withShifts.length,
    },
    snap,
    health,
  };
}
