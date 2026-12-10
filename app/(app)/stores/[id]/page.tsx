import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getStore, listManagedStoreIds, listStores } from "@/lib/data";
import { formatDay, formatTime } from "@/lib/business-date";
import { formatCents } from "@/lib/money";
import { avatarColors, duration, initials } from "@/lib/now";
import { shortStoreName, storeColors } from "@/lib/store-colors";
import { loadSnapshot } from "@/lib/store-snapshot";
import { storeHealth, tonightShift } from "@/lib/store-health";
import { Notice } from "@/components/ui/Notice";
import { AutoRefresh } from "@/components/now/AutoRefresh";
import { MessageList } from "@/components/messages/MessageList";
import { NeedRow, SectionHead, StatusPill, StreakBar } from "@/components/stores/StoreBits";
import { WeekTab } from "./WeekTab";
import { TeamTab } from "./TeamTab";
import { SetupTab } from "./SetupTab";

function nowMs(): number {
  return Date.now();
}

const TABS = [
  ["today", "Today"],
  ["week", "Week"],
  ["team", "Team"],
  ["setup", "Setup"],
] as const;
type TabKey = (typeof TABS)[number][0];

function opensLabel(t: string | null): string | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return `Opens ${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export default async function StorePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; day?: string; msg?: string; error?: string }>;
}) {
  const me = await requireProfile("manager");
  const { id } = await params;
  const sp = await searchParams;
  const tab: TabKey = TABS.some(([k]) => k === sp.tab) ? (sp.tab as TabKey) : "today";
  const [store, managed, all] = await Promise.all([getStore(id), listManagedStoreIds(me.id, me.role), listStores()]);
  if (!store || !managed.has(id)) notFound();
  const now = new Date(nowMs());
  const color = storeColors(all).get(id)?.dot ?? "#98a2b3";
  const self = `/stores/${id}${tab === "today" ? "" : `?tab=${tab}`}`;

  const snap = await loadSnapshot([store], now);
  const f = snap.facts[0];
  const health = storeHealth(f, {
    fill: (day) => `/stores/${id}?tab=week${day ? `&day=${day}` : ""}`,
    closes: `/stores/${id}/closes`,
    requests: `/messages?store=${id}`,
  });
  const sub = [opensLabel(store.opens_at), store.address].filter(Boolean).join(" · ");

  return (
    <>
      {tab === "today" && <AutoRefresh renderedAt={now.getTime()} seconds={120} />}
      <Link href="/stores" className="text-sm font-semibold text-muted">← Stores</Link>
      <div className="-mt-3">
        <div className="flex items-center gap-2.5">
          <span className="size-3 rounded-full" style={{ background: color }} />
          <h1 className="font-heading text-[28px] leading-tight font-bold">{shortStoreName(store.name)}</h1>
          <span className="ml-auto">
            <StatusPill status={health.status} />
          </span>
        </div>
        {sub && <p className="mt-0.5 text-[14px] font-medium text-muted">{sub}</p>}
      </div>

      <nav className="-mt-2 grid grid-cols-4 gap-1 rounded-[14px] bg-[#e9ebf0] p-1" aria-label="Store sections">
        {TABS.map(([k, label]) => (
          <Link
            key={k}
            href={k === "today" ? `/stores/${id}` : `/stores/${id}?tab=${k}`}
            aria-current={k === tab ? "page" : undefined}
            className={`rounded-[11px] py-2 text-center text-[13.5px] font-bold ${k === tab ? "bg-white text-ink shadow-[0_1px_3px_rgba(16,24,40,0.12)]" : "text-[#475467]"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <Notice msg={sp.msg} error={sp.error} />

      {tab === "week" && <WeekTab store={store} me={me} managed={managed} day={sp.day} now={now} />}
      {tab === "team" && <TeamTab store={store} me={me} managed={managed} now={now} />}
      {tab === "setup" && <SetupTab store={store} isOwner={me.role === "owner"} />}
      {tab === "today" && renderToday()}
    </>
  );

  function renderToday() {
    const tonight = tonightShift(f.today);
    const lc = f.lastClose;
    const requests = snap.messages.filter((m) => m.store_id === id);
    const cartons = snap.cartons.get(id) ?? [];
    const maxCartons = Math.max(10, ...cartons.map((c) => c.remaining));
    const storeName = new Map([[id, shortStoreName(store!.name)]]);
    const shifts = [...f.today].sort((a, b) => a.startMin - b.startMin);
    return (
      <>
        {health.needs.length > 0 ? (
          <section>
            <SectionHead title="Needs you here" />
            <div className="flex flex-col gap-2">
              {health.needs.map((n) => (
                <NeedRow key={n.key} n={n} />
              ))}
            </div>
          </section>
        ) : (
          <p className="card flex items-center gap-3 px-4 py-3.5 font-semibold">
            <span className="grid size-8 place-items-center rounded-[10px] bg-[#ecfdf3] text-ok">✓</span>
            All good here. Nothing needs you.
          </p>
        )}

        <section>
          <SectionHead title="On shift now" href="/timesheet" link="Hours" />
          {f.onShift.length ? (
            <ul className="card divide-y divide-[#f2f4f7] overflow-hidden">
              {f.onShift.map((p) => {
                const c = avatarColors(p.userId);
                const ms = now.getTime() - new Date(p.clockIn).getTime();
                return (
                  <li key={p.entryId} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid size-9 place-items-center rounded-full text-[13px] font-bold" style={{ background: c.bg, color: c.fg }}>
                      {initials(p.name)}
                    </span>
                    <span className="flex-1">
                      <span className="block font-semibold">{p.name}</span>
                      <span className="block text-[13px] text-muted">since {formatTime(p.clockIn)}</span>
                    </span>
                    <span className={`font-heading font-bold ${ms > 12 * 3_600_000 ? "text-amber" : ""}`}>{duration(ms)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="card px-4 py-3.5 text-muted">Nobody is clocked in.</p>
          )}
        </section>

        <section>
          <SectionHead title="Today" href={`/stores/${id}?tab=week`} link="Week" />
          {shifts.length ? (
            <div className="card overflow-hidden">
              {shifts.map((s, i) => (
                <div key={s.id} className={`flex items-center gap-3 px-4 py-2.5 ${i ? "border-t border-[#f2f4f7]" : ""} ${s.over ? "opacity-55" : ""}`}>
                  <span className="w-[66px] shrink-0 text-[12px] leading-tight font-bold text-muted">
                    {s.id === tonight?.id && shifts.length > 1 ? "Tonight" : s.name}
                    <span className="block font-semibold text-faint">{s.times}</span>
                  </span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                    {s.people
                      .filter((p) => !p.onLeave)
                      .map((p) => {
                        const c = avatarColors(p.id);
                        const here = f.onShift.some((o) => o.userId === p.id);
                        return (
                          <span key={p.id} className="flex items-center gap-2 text-[14.5px] font-bold">
                            <span className="grid size-7 place-items-center rounded-full text-[11px] font-extrabold" style={{ background: c.bg, color: c.fg }}>
                              {p.name.charAt(0).toUpperCase()}
                            </span>
                            {p.name.split(" ")[0]}
                            {here && <span className="pill bg-[#ecfdf3] px-2 py-0.5 text-[11px] text-ok">here</span>}
                          </span>
                        );
                      })}
                    {s.gaps > 0 && !s.over && (
                      <Link
                        href={`/stores/${id}?tab=week&day=${snap.today}`}
                        className="flex flex-1 items-center justify-between rounded-xl border-[1.5px] border-dashed border-[#fda29b] bg-[#fffbfa] py-1 pr-1 pl-2.5 text-[13.5px] font-bold text-[#d92d20]"
                      >
                        Nobody yet
                        <span className="rounded-lg bg-[#d92d20] px-3 py-1.5 text-[12.5px] text-white">Fill</span>
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Link href={`/settings/employees/shifts/setup?store=${id}`} className="card block px-4 py-3.5 text-muted">
              No shift times set yet. <span className="font-semibold text-accent">Set them up</span>
            </Link>
          )}
        </section>

        <section>
          <SectionHead title="Last close" href={`/stores/${id}/closes`} link="All closes" />
          {lc ? (
            <div className="card overflow-hidden">
              <Link href={`/close/${lc.id}/review`} className="flex items-center gap-3 px-4 py-3 active:bg-canvas">
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-[11px] font-extrabold ${!lc.balanced ? "bg-[#fef3f2] text-[#d92d20]" : lc.flags ? "bg-[#fffaeb] text-amber" : "bg-[#ecfdf3] text-ok"}`}
                >
                  {!lc.balanced ? "!" : lc.flags ? lc.flags : "✓"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {!lc.balanced ? `${formatCents(lc.overShortCents ?? 0)} ${(lc.overShortCents ?? 0) < 0 ? "short" : "over"}` : lc.flags ? `${lc.flags} to check` : "Clean close"}
                    {lc.submittedBy ? ` by ${(snap.personName.get(lc.submittedBy) ?? "").split(" ")[0]}` : ""}
                  </span>
                  <span className="block text-[13px] text-muted">
                    {formatDay(lc.businessDate)} · submitted {formatTime(lc.submittedAt)}
                  </span>
                </span>
              </Link>
              <div className="grid grid-cols-3 border-t border-[#f2f4f7] px-4 py-3">
                <div>
                  <p className="font-heading text-[22px] font-extrabold">{formatCents(lc.scratchCents)}</p>
                  <p className="text-[12px] font-semibold text-muted">Scratch sold</p>
                </div>
                <div>
                  <p className={`font-heading text-[22px] font-extrabold ${lc.overShortCents != null && lc.overShortCents < 0 ? "text-[#d92d20]" : ""}`}>
                    {lc.overShortCents == null ? "—" : formatCents(lc.overShortCents)}
                  </p>
                  <p className="text-[12px] font-semibold text-muted">Over/short</p>
                </div>
                <div>
                  <p className={`font-heading text-[22px] font-extrabold ${lc.flags ? "text-amber" : "text-ok"}`}>{lc.flags}</p>
                  <p className="text-[12px] font-semibold text-muted">Flags</p>
                </div>
              </div>
              <div className="px-4 pb-3">
                <StreakBar recent={f.recent} streak={health.streak} />
              </div>
            </div>
          ) : (
            <p className="card px-4 py-3.5 text-muted">No closes yet.</p>
          )}
        </section>

        <section>
          <SectionHead title={`Requests${requests.length ? ` · ${requests.length} open` : ""}`} href={`/messages?store=${id}`} link="All" />
          {requests.length ? (
            <MessageList rows={requests.slice(0, 3)} owner storeName={storeName} personName={snap.personName} back={self} />
          ) : (
            <p className="card px-4 py-3.5 text-muted">No open requests.</p>
          )}
        </section>

        <section>
          <SectionHead title="Lottery" href={`/stock?store=${id}`} link="Bins" />
          <Link href={`/stock?store=${id}`} className="card block overflow-hidden active:bg-canvas">
            <div className="grid grid-cols-3 px-4 py-3">
              <div>
                <p className="font-heading text-[24px] font-extrabold">{f.activePacks}</p>
                <p className="text-[12px] font-semibold text-muted">Active packs</p>
              </div>
              <div>
                <p className={`font-heading text-[24px] font-extrabold ${f.almostOutBins.length ? "text-amber" : ""}`}>{f.almostOutBins.length}</p>
                <p className="text-[12px] font-semibold text-muted">Almost out</p>
              </div>
              <div>
                <p className="font-heading text-[24px] font-extrabold">{f.emptyBins.length}</p>
                <p className="text-[12px] font-semibold text-muted">Empty bins</p>
              </div>
            </div>
            {(f.almostOutBins.length > 0 || f.emptyBins.length > 0) && (
              <p className="border-t border-[#f2f4f7] px-4 py-2.5 text-[13.5px] font-semibold">
                {f.almostOutBins.length > 0 && <>Almost out: bin{f.almostOutBins.length > 1 ? "s" : ""} {f.almostOutBins.slice(0, 8).join(", ")}</>}
                {f.emptyBins.length > 0 && (
                  <span className="block text-[12.5px] text-muted">
                    Empty: bin{f.emptyBins.length > 1 ? "s" : ""} {f.emptyBins.slice(0, 8).join(", ")}
                    {f.emptyBins.length > 8 ? "…" : ""} · needs a new pack
                  </span>
                )}
              </p>
            )}
          </Link>
        </section>

        <section>
          <SectionHead title="Cartons" href={`/stock?store=${id}`} link="All stock" />
          {cartons.length ? (
            <div className="card px-4 pt-1 pb-3">
              {cartons.slice(0, 4).map((c) => (
                <div key={c.name} className="pt-2.5">
                  <div className="flex justify-between text-[14px] font-semibold">
                    <span>{c.name}</span>
                    <span>{c.remaining}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#f2f4f7]">
                    <i
                      className={`block h-full rounded-full ${c.remaining <= 5 ? "bg-[#f79009]" : "bg-[#12b76a]"}`}
                      style={{ width: `${Math.max(4, Math.min(100, (c.remaining / maxCartons) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
              {cartons.length > 4 && <p className="pt-2.5 text-[13px] font-semibold text-muted">+{cartons.length - 4} more, lowest shown first</p>}
            </div>
          ) : (
            <p className="card px-4 py-3.5 text-muted">Counts show after the first close.</p>
          )}
        </section>
      </>
    );
  }
}
