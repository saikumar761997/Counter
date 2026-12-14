import Link from "next/link";
import { Bell, CalendarDays, ChevronRight, Clock, Download, History, ListChecks, Package, type LucideIcon } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { businessDate, formatDay } from "@/lib/business-date";
import { addDays, periodFor, weekdayOf } from "@/lib/pay";
import { formatCents } from "@/lib/money";
import { buildPayRows, getPaySettings, listEntries, listRates, minutesByUser } from "@/lib/people";
import { ROLE_LABEL, isOffice } from "@/lib/roles";
import { shortStoreName, sortStores } from "@/lib/store-colors";
import { loadSnapshot } from "@/lib/store-snapshot";
import { createClient } from "@/lib/supabase/server";
import { AccountMenu } from "@/components/AccountMenu";
import { Avatar } from "@/components/ui/Avatar";

function nowMs(): number {
  return Date.now();
}
const WD = ["M", "T", "W", "T", "F", "S", "S"];
const NEAR_OT_MIN = 36 * 60;

type CloseRow = { store_id: string; business_date: string; balanced: boolean | null; cash_over_short_cents: number | null; counted_scratch_cents: number | null };

/** More: the business at a glance (pay, the week, team) and the rules that apply to every store. */
export default async function MorePage() {
  const me = await requireProfile("manager");
  const isOwner = isOffice(me.role);
  const realOwner = me.role === "owner";
  const now = new Date(nowMs());
  const today = businessDate(now);
  const monday = addDays(today, -weekdayOf(today));
  const supabase = await createClient();

  const [managed, all, settings] = await Promise.all([listManagedStoreIds(me.id, me.role), listStores(), getPaySettings()]);
  const stores = sortStores(all.filter((s) => s.active && managed.has(s.id)));
  const ids = stores.map((s) => s.id);
  const period = periodFor(today, settings.anchor, settings.kind);
  const none = { data: [] as never[] };

  const [snap, closesRes, weekEntries, periodEntries, rates, orgRes, tasksRes, brandsRes] = await Promise.all([
    loadSnapshot(stores, now),
    ids.length
      ? supabase
          .from("closes")
          .select("store_id, business_date, balanced, cash_over_short_cents, counted_scratch_cents")
          .in("store_id", ids)
          .eq("status", "submitted")
          .gte("business_date", addDays(today, -14))
      : none,
    listEntries(monday, addDays(monday, 7)),
    isOwner ? listEntries(period.start, period.end) : Promise.resolve([]),
    isOwner ? listRates() : Promise.resolve(new Map<string, number>()),
    supabase.from("orgs").select("name").maybeSingle(),
    isOwner ? supabase.from("checklist_tasks").select("kind").eq("active", true) : none,
    isOwner ? supabase.from("carton_brands").select("name").eq("active", true) : none,
  ]);

  // The last 7 nights (ending tonight once tonight is closed) vs the 7 before. A rolling window,
  // so Monday afternoon shows a full week instead of zeros and "▼ 100%".
  const closes = (closesRes.data ?? []) as CloseRow[];
  const end = closes.some((c) => c.business_date === today) ? today : addDays(today, -1);
  const from = addDays(end, -6);
  const thisWeek = closes.filter((c) => c.business_date >= monday);
  const recent = closes.filter((c) => c.business_date >= from && c.business_date <= end);
  const before = closes.filter((c) => c.business_date >= addDays(from, -7) && c.business_date < from);
  const scratch = recent.reduce((s, c) => s + Number(c.counted_scratch_cents ?? 0), 0);
  const scratchBefore = before.reduce((s, c) => s + Number(c.counted_scratch_cents ?? 0), 0);
  const change = scratchBefore > 0 && before.length >= recent.length ? Math.round(((scratch - scratchBefore) / scratchBefore) * 100) : null;
  const cash = recent.reduce((s, c) => s + Number(c.cash_over_short_cents ?? 0), 0);
  const shortCount = recent.filter((c) => Number(c.cash_over_short_cents ?? 0) < 0).length;
  const balanced = recent.filter((c) => c.balanced === true).length;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const perDay = days.map((d) => recent.filter((c) => c.business_date === d).reduce((s, c) => s + Number(c.counted_scratch_cents ?? 0), 0));
  const maxDay = Math.max(1, ...perDay);
  const balancedBy = new Map<string, number>();
  for (const c of recent) if (c.balanced) balancedBy.set(c.store_id, (balancedBy.get(c.store_id) ?? 0) + 1);
  const best = [...balancedBy.entries()].sort((a, b) => b[1] - a[1])[0];
  const bestName = best ? shortStoreName(stores.find((s) => s.id === best[0])?.name ?? "") : null;

  // Team and coverage.
  const onNow = snap.facts.flatMap((f) => f.onShift);
  const team = snap.employees.filter((e) => e.active && !isOffice(e.role));
  // Same count as Today: shifts still to come today plus the next 6 days.
  const gaps = snap.facts.reduce((n, f) => n + f.today.filter((t) => !t.over).reduce((m, t) => m + t.gaps, 0) + f.weekGaps.reduce((m, d) => m + d.gaps, 0), 0);
  const openRequests = snap.facts.reduce((n, f) => n + f.openRequests, 0);
  const weekMin = minutesByUser(weekEntries, now);
  const myWeek = weekMin.get(me.id) ?? 0;

  // Pay period (owner).
  const rows = isOwner ? buildPayRows(snap.employees, periodEntries, rates, period, now) : [];
  const pay = rows.reduce((s, r) => s + (r.payCents ?? 0), 0);
  const periodMin = rows.reduce((s, r) => s + r.totals.totalMin, 0);
  const edits = rows.reduce((s, r) => s + r.edited, 0);
  const nearOt = [...weekMin.entries()].filter(([uid, m]) => m >= NEAR_OT_MIN && uid !== me.id).length;
  const missingRates = rows.filter((r) => r.rateCents === null).length;
  const periodLabel = `${formatDay(period.start)} – ${formatDay(addDays(period.end, -1))}`;

  const tasks = (tasksRes.data ?? []) as { kind: string }[];
  const brands = new Set(((brandsRes.data ?? []) as { name: string }[]).map((b) => b.name.trim().toLowerCase()));
  const alertsOn = stores.filter((s) => s.open_alert_minutes).length;
  const orgName = (orgRes.data as { name: string } | null)?.name;
  const teamFaces = (onNow.length ? onNow.map((p) => ({ id: p.userId, name: p.name })) : team.map((e) => ({ id: e.id, name: e.full_name }))).slice(0, 3);

  return (
    <>
      <div className="flex items-center gap-3">
        <AccountMenu id={me.id} name={me.full_name} role={me.role} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-[24px] leading-tight font-extrabold">{isOwner ? (orgName ?? "Your stores") : me.full_name.split(" ")[0]}</h1>
          <p className="truncate text-[13px] font-semibold text-muted">
            {isOwner
              ? `${ROLE_LABEL[me.role]} · ${stores.length} store${stores.length === 1 ? "" : "s"} · ${team.length} people`
              : `Manager · ${stores.map((s) => shortStoreName(s.name)).join(", ") || "no stores yet"}`}
          </p>
        </div>
      </div>

      {isOwner ? (
        <section className="relative -mt-1 overflow-hidden rounded-[26px] bg-ink p-[18px] text-white">
          <span
            className="pointer-events-none absolute -top-16 -right-14 size-52 rounded-full"
            style={{ background: "radial-gradient(circle, rgba(52,211,153,0.32), transparent 70%)" }}
            aria-hidden
          />
          <p className="eyebrow relative">Pay period · {periodLabel}</p>
          <p className="relative mt-1.5 font-heading text-[42px] leading-none font-extrabold tnum">
            {formatCents(pay)}
            <span className="ml-1.5 text-[15px] font-semibold tracking-normal text-faint">so far</span>
          </p>
          <div className="relative mt-3.5 grid grid-cols-3 gap-2">
            <Stat value={`${Math.round(periodMin / 60)}h`} label="worked" />
            <Stat value={String(nearOt)} label="near overtime" warn={nearOt > 0} />
            <Stat value={String(edits)} label="time edits" />
          </div>
          {missingRates > 0 && (
            <p className="relative mt-2.5 text-[12.5px] font-semibold text-[#fdb022]">
              {missingRates} {missingRates === 1 ? "person has" : "people have"} no pay rate yet, so the total is low.
            </p>
          )}
          <div className="relative mt-3.5 grid grid-cols-2 gap-2">
            <Link href="/settings/employees/pay" className="flex min-h-12 items-center justify-center rounded-2xl bg-white text-[14.5px] font-extrabold text-ink active:scale-[0.98]">
              Review hours
            </Link>
            <a
              href={`/settings/employees/pay/csv?day=${period.start}`}
              className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/10 text-[14.5px] font-extrabold text-white active:scale-[0.98]"
            >
              <Download size={16} aria-hidden /> Export
            </a>
          </div>
        </section>
      ) : (
        <section className="relative -mt-1 overflow-hidden rounded-[26px] bg-[#0f2a24] p-[18px] text-white">
          <span
            className="pointer-events-none absolute -top-16 -right-14 size-52 rounded-full"
            style={{ background: "radial-gradient(circle, rgba(52,211,153,0.3), transparent 70%)" }}
            aria-hidden
          />
          <p className="eyebrow relative text-[#8fb8ab]">Your stores this week</p>
          <p className="relative mt-1.5 font-heading text-[42px] leading-none font-extrabold">
            {gaps ? `${gaps} gap${gaps === 1 ? "" : "s"}` : "Covered"}
            <span className="ml-1.5 text-[15px] font-semibold tracking-normal text-[#8fb8ab]">{gaps ? "left to fill" : "every shift"}</span>
          </p>
          <div className="relative mt-3.5 grid grid-cols-3 gap-2">
            <Stat value={String(thisWeek.length)} label="closes done" />
            <Stat value={`${Math.round([...weekMin.values()].reduce((a, b) => a + b, 0) / 60)}h`} label="team hours" />
            <Stat value={String(openRequests)} label={openRequests === 1 ? "open request" : "open requests"} />
          </div>
          {gaps > 0 && (
            <Link href="/settings/employees/shifts" className="relative mt-3.5 flex min-h-12 items-center justify-center rounded-2xl bg-white text-[14.5px] font-extrabold text-ink active:scale-[0.98]">
              Fill gaps
            </Link>
          )}
        </section>
      )}

      {isOwner && recent.length + before.length > 0 && (
        <section className="card -mt-2 px-4 pt-4 pb-3.5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="eyebrow">Last 7 nights, all stores</h2>
            <span className="text-[12px] font-semibold text-faint">{recent.length} closes</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <div>
              <p className="font-heading text-[20px] font-extrabold tnum">{formatCents(scratch).replace(/\.\d\d$/, "")}</p>
              <p className="text-[12px] font-semibold text-muted">scratch sold</p>
              {change !== null && (
                <p className={`text-[11.5px] font-extrabold ${change >= 0 ? "text-ok" : "text-[#c4320a]"}`}>
                  {change === 0 ? "Same as the week before" : `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}% vs the week before`}
                </p>
              )}
            </div>
            <div>
              <p className={`font-heading text-[20px] font-extrabold tnum ${cash < 0 ? "text-[#c4320a]" : ""}`}>
                {cash < 0 ? "−" : cash > 0 ? "+" : ""}
                {formatCents(Math.abs(cash)).replace(/\.00$/, "")}
              </p>
              <p className="text-[12px] font-semibold text-muted">cash over/short</p>
              <p className="text-[11.5px] font-extrabold text-muted">{shortCount ? `${shortCount} short` : "none short"}</p>
            </div>
            <div>
              <p className="font-heading text-[20px] font-extrabold tnum">
                {balanced}
                <span className="text-[15px] text-faint">/{recent.length}</span>
              </p>
              <p className="text-[12px] font-semibold text-muted">balanced</p>
              {bestName && <p className="text-[11.5px] font-extrabold text-ok">best: {bestName}</p>}
            </div>
          </div>
          <div className="mt-3.5 flex h-9 items-end gap-[5px]" aria-label="Scratch sold per day">
            {perDay.map((v, i) => (
              <i
                key={days[i]}
                className={`block flex-1 rounded-[5px] ${days[i] === end ? "bg-ink" : "bg-[#e4e3de]"}`}
                style={{ height: `${Math.max(12, (v / maxDay) * 100)}%` }}
              />
            ))}
          </div>
          <div className="mt-1 flex gap-[5px]">
            {days.map((day) => (
              <span key={day} className={`flex-1 text-center text-[10.5px] font-bold ${day === end ? "text-ink" : "text-faint"}`}>
                {WD[weekdayOf(day)]}
              </span>
            ))}
          </div>
        </section>
      )}

      <Group title="Team">
        <Row
          href="/settings/employees"
          lead={
            <span className="flex">
              {teamFaces.map((p, i) => (
                <span key={p.id} className={`rounded-full ring-[2.5px] ring-white ${i ? "-ml-2.5" : ""}`}>
                  <Avatar id={p.id} name={p.name} size="size-[30px] text-[11px] font-extrabold" />
                </span>
              ))}
            </span>
          }
          title="People"
          sub={`${onNow.length ? `${onNow.length} on now · ` : ""}${isOwner ? "PINs, pay rates" : `${team.length} on the team`}`}
        />
        <Row
          href="/settings/employees/shifts"
          icon={CalendarDays}
          tint={gaps ? "bg-[#fef3f2] text-[#d92d20]" : "bg-[#ecfdf3] text-ok"}
          title="Schedule"
          sub={isOwner ? "All stores" : stores.map((s) => shortStoreName(s.name)).join(", ")}
          badge={gaps ? `${gaps} open` : undefined}
        />
        {!isOwner && <Row href="/timesheet" icon={Clock} tint="bg-[#f1f0ec] text-[#3d4148]" title="My hours" sub={`${(myWeek / 60).toFixed(1)}h this week`} />}
      </Group>

      {isOwner && (
        <Group title={realOwner ? "Rules for every store" : "Pay rules"}>
          {realOwner && (<>
          <Row
            href="/settings/checklists"
            icon={ListChecks}
            tint="bg-[#ecfdf3] text-ok"
            title="Checklists"
            sub={`${tasks.filter((t) => t.kind === "opening").length} opening · ${tasks.filter((t) => t.kind === "closing").length} closing`}
          />
          <Row href="/settings/cartons" icon={Package} tint="bg-[#eef4ff] text-[#3538cd]" title="Carton brands" sub={`${brands.size} counted at close`} />
          </>)}
          <Row
            href="/settings/employees/pay?rules=1#pay-settings"
            icon={Clock}
            tint="bg-[#fffaeb] text-[#b54708]"
            title="Pay rules"
            sub={`${settings.kind === "weekly" ? "Weekly" : "Every 2 weeks"} · overtime after 40h`}
          />
          {realOwner && <Row
            href="/settings/stores"
            icon={Bell}
            tint="bg-[#f4f3ff] text-[#6941c6]"
            title="Stores & alerts"
            sub={`Hours · "not open" alert at ${alertsOn} of ${stores.length}`}
          />}
        </Group>
      )}

      <div className="flex justify-center gap-6 text-[13.5px] font-bold text-muted">
        {isOwner && (
          <Link href="/settings/audit" className="flex items-center gap-1.5">
            <History size={15} aria-hidden /> Change log
          </Link>
        )}
        <Link href="/messages" className="flex items-center gap-1.5">
          All requests
        </Link>
      </div>
    </>
  );
}

function Stat({ value, label, warn }: { value: string; label: string; warn?: boolean }) {
  return (
    <div className="rounded-[14px] bg-white/[0.07] px-2.5 py-2">
      <p className={`text-[17px] font-extrabold tnum ${warn ? "text-[#fdb022]" : ""}`}>{value}</p>
      <p className="text-[11.5px] leading-tight font-semibold text-white/60">{label}</p>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="eyebrow mb-2 px-1.5">{title}</h2>
      <nav className="card divide-y divide-[#f1f0ec] overflow-hidden">{children}</nav>
    </section>
  );
}

function Row({
  href,
  icon: Icon,
  tint,
  lead,
  title,
  sub,
  badge,
}: {
  href: string;
  icon?: LucideIcon;
  tint?: string;
  lead?: React.ReactNode;
  title: string;
  sub: string;
  badge?: string;
}) {
  return (
    <Link href={href} className="flex min-h-[64px] items-center gap-3 px-4 py-3 active:bg-canvas">
      {lead ??
        (Icon && (
          <span className={`grid size-[38px] shrink-0 place-items-center rounded-xl ${tint}`}>
            <Icon size={19} aria-hidden />
          </span>
        ))}
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-bold">{title}</span>
        <span className="block truncate text-[13px] font-medium text-muted">{sub}</span>
      </span>
      {badge && <span className="shrink-0 rounded-full bg-[#fee4e2] px-2.5 py-[3px] text-[12px] font-extrabold text-[#b42318]">{badge}</span>}
      <ChevronRight size={18} className="shrink-0 text-[#c3c2bc]" aria-hidden />
    </Link>
  );
}
