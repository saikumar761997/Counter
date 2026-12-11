import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Inbox, Package, Phone, Settings2, Ticket, type LucideIcon } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds, listStores } from "@/lib/data";
import { formatTime } from "@/lib/business-date";
import { formatCents } from "@/lib/money";
import { addDays, weekdayOf } from "@/lib/pay";
import { avatarColors, initials } from "@/lib/now";
import { dayRoster } from "@/lib/schedule";
import { loadSchedule } from "@/lib/schedule-data";
import { displayPhone } from "@/lib/people";
import { shortStoreName, storeColors } from "@/lib/store-colors";
import { loadSnapshot } from "@/lib/store-snapshot";
import { storeHealth, tonightShift } from "@/lib/store-health";
import { createClient } from "@/lib/supabase/server";
import { Notice } from "@/components/ui/Notice";
import { AutoRefresh } from "@/components/now/AutoRefresh";
import { NeedRow, StatusPill } from "@/components/stores/StoreBits";

function nowMs(): number {
  return Date.now();
}
const WD = ["M", "T", "W", "T", "F", "S", "S"];

/** One store on one screen: who's on, the week, the money trend, and a line each for everything else. */
export default async function StorePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const sp = await searchParams;
  const [store, managed, all] = await Promise.all([getStore(id), listManagedStoreIds(me.id, me.role), listStores()]);
  if (!store || !managed.has(id)) notFound();
  const now = new Date(nowMs());
  const color = storeColors(all).get(id)?.dot ?? "#9a9ea6";
  const snap = await loadSnapshot([store], now);
  const f = snap.facts[0];
  const health = storeHealth(f, { fill: (d) => `/stores/${id}/week${d ? `?day=${d}` : ""}`, closes: `/stores/${id}/closes`, requests: `/messages?store=${id}` });
  const today = snap.today;
  const monday = addDays(today, -weekdayOf(today));
  const supabase = await createClient();
  const monthStart = `${today.slice(0, 8)}01`;
  const [sched, closesRes, doneRes] = await Promise.all([
    loadSchedule(monday, addDays(monday, 6)),
    supabase
      .from("closes")
      .select("id, business_date, counted_scratch_cents, balanced")
      .eq("store_id", id)
      .eq("status", "submitted")
      .order("submitted_at", { ascending: false })
      .limit(7),
    supabase.from("owner_messages").select("id", { count: "exact", head: true }).eq("store_id", id).gte("done_at", `${monthStart}T05:00:00Z`),
  ]);
  const mine = { ...sched, shifts: sched.shifts.filter((s) => s.store_id === id) };
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const grid = days.map((d) => ({ day: d, roster: dayRoster(d, mine) }));
  const closes = ((closesRes.data ?? []) as { id: string; business_date: string; counted_scratch_cents: number | null; balanced: boolean | null }[]).reverse();
  const maxSold = Math.max(1, ...closes.map((c) => Number(c.counted_scratch_cents ?? 0)));
  const empBy = new Map(snap.employees.map((e) => [e.id, e]));
  const tonight = tonightShift(f.today);
  const cartons = snap.cartons.get(id) ?? [];
  const firstName = (uid: string) => (snap.personName.get(uid) ?? "?").split(" ")[0];
  const shorts = closes.filter((c) => c.balanced === false).length;

  return (
    <>
      <AutoRefresh renderedAt={now.getTime()} seconds={120} />
      <div
        className="-mx-5 -mt-[max(env(safe-area-inset-top),20px)] px-5 pt-[max(env(safe-area-inset-top),20px)] pb-1"
        style={{ background: `linear-gradient(180deg, ${color}26 0%, ${color}0d 60%, ${color}00 100%)` }}
      >
        <Link href="/stores" className="text-[14px] font-bold" style={{ color }}>
          ‹ Stores
        </Link>
        <div className="mt-2 flex items-end gap-2.5">
          <h1 className="font-heading text-[40px] leading-none font-extrabold">{shortStoreName(store.name)}</h1>
          <span className="mb-1 ml-auto">
            <StatusPill status={health.status} />
          </span>
        </div>
      </div>
      <Notice msg={sp.msg} error={sp.error} />

      <section className="card -mt-2 p-3.5">
        {f.onShift.length ? (
          f.onShift.map((p) => {
            const c = avatarColors(p.userId);
            const phone = displayPhone(empBy.get(p.userId) ?? { phone: null });
            return (
              <div key={p.entryId} className="flex items-center gap-2.5 pb-3">
                <span className="grid size-[38px] shrink-0 place-items-center rounded-full text-[13px] font-extrabold" style={{ background: c.bg, color: c.fg }}>
                  {initials(p.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-extrabold">{p.name.split(" ")[0]} is on</span>
                  <span className="block text-[12.5px] font-semibold text-muted">
                    since {formatTime(p.clockIn)}
                    {tonight && tonight.people.some((x) => x.id === p.userId) ? ` · closing ${tonight.times}` : ""}
                  </span>
                </span>
                {phone && (
                  <a href={`tel:${phone.e164}`} className="grid size-10 place-items-center rounded-full bg-ink text-white" aria-label={`Call ${p.name}`}>
                    <Phone size={17} aria-hidden />
                  </a>
                )}
              </div>
            );
          })
        ) : (
          <p className="pb-3 text-[14px] font-bold text-muted">Nobody clocked in right now.</p>
        )}

        {mine.shifts.length ? (
          <Link href={`/stores/${id}/week`} className="block" aria-label="This week's schedule">
            <div className="grid items-center gap-1 text-[11px] font-extrabold text-faint" style={{ gridTemplateColumns: "48px repeat(7, 1fr)" }}>
              <span />
              {days.map((d, i) => (
                <span key={d} className={`text-center ${d === today ? "text-ink" : ""}`}>
                  {WD[i]}
                </span>
              ))}
              {mine.shifts.map((s) => (
                <Row key={s.id} label={s.name} cells={grid.map((g) => ({ day: g.day, r: g.roster.find((x) => x.shift.id === s.id)! }))} today={today} first={firstName} />
              ))}
            </div>
            <span className="mt-2 block text-center text-[12px] font-semibold text-muted">Tap to plan the week or fill a +</span>
          </Link>
        ) : (
          <Link href={`/settings/employees/shifts/setup?store=${id}`} className="block text-[13.5px] font-semibold text-accent">
            Set this store&apos;s shift times to plan the week ›
          </Link>
        )}
      </section>

      {health.needs.length > 0 && (
        <section className="-mt-2 flex flex-col gap-2">
          {health.needs.map((n) => (
            <NeedRow key={n.key} n={n} />
          ))}
        </section>
      )}

      <Link href={`/stores/${id}/closes`} className="card -mt-2 block px-4 pt-3 pb-3.5 active:bg-canvas">
        <span className="flex items-baseline justify-between">
          <span>
            <span className="block text-[14.5px] font-bold">{closes.length ? `Last ${closes.length} closes` : "Closes"}</span>
            <span className="block text-[12.5px] font-semibold text-muted">
              {!closes.length ? "No closes yet" : shorts ? `Scratch sold · ${shorts} short` : health.streak >= 2 ? `Scratch sold · ${health.streak} clean in a row` : "Scratch sold"}
            </span>
          </span>
          <span className="font-heading text-[16px] font-extrabold">{f.lastClose ? formatCents(f.lastClose.scratchCents) : "—"}</span>
        </span>
        {closes.length > 0 && (
          <span className="mt-2.5 flex h-11 items-end gap-1.5">
            {closes.map((c, i) => (
              <i
                key={c.id}
                className={`block flex-1 rounded-t-[5px] rounded-b-[2px] ${c.balanced === false ? "bg-[#fda29b]" : i === closes.length - 1 ? "bg-[#2e90fa]" : "bg-[#d1e9ff]"}`}
                style={{ height: `${Math.max(8, (Number(c.counted_scratch_cents ?? 0) / maxSold) * 100)}%` }}
              />
            ))}
          </span>
        )}
      </Link>

      <nav className="card -mt-2 divide-y divide-[#f1f0ec] overflow-hidden">
        <Line
          href={`/stock?store=${id}`}
          title="Lottery"
          icon={Ticket}
          tint="bg-[#eef4ff] text-[#3538cd]"
          sub={`${f.activePacks} packs${f.almostOutBins.length ? ` · bin${f.almostOutBins.length > 1 ? "s" : ""} ${f.almostOutBins.slice(0, 4).join(", ")} almost out` : ""}${f.emptyBins.length ? ` · ${f.emptyBins.length} empty` : ""}`}
        />
        <Line
          href={`/stock?store=${id}`}
          title="Cartons"
          icon={Package}
          tint="bg-[#fff6ed] text-[#c4320a]"
          sub={
            cartons.length
              ? cartons
                  .slice(0, 2)
                  .map((c) => `${c.name} ${c.remaining}`)
                  .join(" · ") + (f.lowCartons.length ? ` · ${f.lowCartons.length} low` : "")
              : "Counts show after the first close"
          }
        />
        <Line href={`/messages?store=${id}`} title="Requests" icon={Inbox} tint="bg-[#f4f3ff] text-[#6941c6]" sub={`${f.openRequests} open · ${doneRes.count ?? 0} done this month`} />
        <Line href={`/stores/${id}/team`} title="Team & setup" icon={Settings2} tint="bg-[#f1f0ec] text-[#3d4148]" sub="Who works here, hours, bins, checklists" />
      </nav>
    </>
  );
}

function Row({
  label,
  cells,
  today,
  first,
}: {
  label: string;
  cells: { day: string; r: { people: { user_id: string; onLeave: boolean }[]; gaps: number } }[];
  today: string;
  first: (id: string) => string;
}) {
  return (
    <>
      <span className="truncate text-[11px] font-bold text-muted">{label}</span>
      {cells.map(({ day, r }) => {
        const on = r.people.filter((p) => !p.onLeave);
        const gap = r.gaps > 0;
        return (
          <span
            key={day}
            className={`grid h-[26px] place-items-center rounded-lg text-[10.5px] font-extrabold ${gap ? "border-[1.5px] border-dashed border-[#fda29b] bg-[#fef3f2] text-[#d92d20]" : "bg-[#ecfdf3] text-ok"} ${day === today ? "outline-2 outline-offset-1 outline-ink" : ""} ${day < today ? "opacity-50" : ""}`}
          >
            {gap ? "+" : on.map((p) => first(p.user_id).charAt(0)).join("")}
          </span>
        );
      })}
    </>
  );
}

function Line({ href, title, sub, icon: Icon, tint }: { href: string; title: string; sub: string; icon: LucideIcon; tint: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 active:bg-canvas">
      <span className={`grid size-[38px] shrink-0 place-items-center rounded-xl ${tint}`}>
        <Icon size={19} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">{title}</span>
        <span className="block truncate text-[12.5px] font-semibold text-muted">{sub}</span>
      </span>
      <ChevronRight size={18} className="text-faint" aria-hidden />
    </Link>
  );
}
