import Link from "next/link";
import { Phone } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { requireProfile } from "@/lib/auth";
import { listManagedStoreIds, listStores } from "@/lib/data";
import { formatDay, formatTime } from "@/lib/business-date";
import { formatCents } from "@/lib/money";
import { greeting } from "@/lib/now";
import { sortStores } from "@/lib/store-colors";
import { loadInbox, type InboxAction, type InboxItem } from "@/lib/inbox";
import { Notice } from "@/components/ui/Notice";
import { AutoRefresh } from "@/components/now/AutoRefresh";
import { SwipeCard } from "@/components/now/SwipeCard";
import { MyShift } from "@/components/now/MyShift";
import { managerClockOut, reviewTimeEdit } from "../time/actions";
import { setRequestDone } from "../messages/actions";

function nowMs(): number {
  return Date.now();
}

const BTN: Record<string, string> = {
  primary: "bg-ink text-white",
  red: "bg-[#d92d20] text-white",
  green: "bg-ok text-white",
  plain: "bg-[#efeeea] text-ink",
};
const btn = (style?: string) => `flex min-h-11 flex-1 items-center justify-center rounded-2xl px-3 text-[14px] font-extrabold transition active:scale-[0.98] ${BTN[style ?? "plain"]}`;

function Action({ a }: { a: InboxAction }) {
  if (a.kind === "link") {
    const external = a.href.startsWith("tel:") || a.href.startsWith("sms:");
    return external ? (
      <a href={a.href} className={btn(a.style)}>
        {a.label}
      </a>
    ) : (
      <Link href={a.href} className={btn(a.style)}>
        {a.label}
      </Link>
    );
  }
  if (a.kind === "done") {
    return (
      <form action={setRequestDone} className="flex flex-1">
        <input type="hidden" name="message_id" value={a.messageId} />
        <input type="hidden" name="back" value="/now" />
        <button className={btn("green")}>{a.label}</button>
      </form>
    );
  }
  if (a.kind === "edit") {
    return (
      <form action={reviewTimeEdit} className="flex flex-1">
        <input type="hidden" name="entry_id" value={a.entryId} />
        <input type="hidden" name="decision" value={a.decision} />
        <input type="hidden" name="back" value="/now" />
        <button className={btn(a.style)}>{a.label}</button>
      </form>
    );
  }
  return (
    <form action={managerClockOut} className="flex flex-1">
      <input type="hidden" name="entry_id" value={a.entryId} />
      <input type="hidden" name="date" value={a.date} />
      <input type="hidden" name="time" value={a.time} />
      <input type="hidden" name="back" value="/now" />
      <button className={btn("primary")}>{a.label}</button>
    </form>
  );
}

function Card({ i }: { i: InboxItem }) {
  const tone = i.tone === "red" ? "text-[#d92d20]" : i.tone === "amber" ? "text-[#b54708]" : "text-faint";
  return (
    <SwipeCard itemKey={i.key} messageId={i.swipeDone?.messageId}>
      <article className="card relative overflow-hidden px-4 py-4">
        <div className="flex gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[12px] font-bold text-muted">
              <span className="size-2 shrink-0 rounded-full" style={{ background: i.dot }} />
              <Link href={`/stores/${i.storeId}`} className="truncate">
                {i.context}
              </Link>
              {i.when && <span className={`ml-auto shrink-0 font-bold ${tone}`}>{i.when}</span>}
            </p>
            <h3 className="mt-1 font-heading text-[17px] leading-snug font-extrabold">{i.title}</h3>
            {i.why && <p className="mt-0.5 text-[13px] font-semibold text-[#4a4d53]">{i.why}</p>}
          </div>
          {i.photo && (
            <a href={i.photo} target="_blank" rel="noreferrer" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.photo} alt="Photo from the store" className="size-14 rounded-xl object-cover" />
            </a>
          )}
        </div>
        {i.who && (
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl bg-canvas px-2.5 py-2">
            <Avatar id={i.who.id} name={i.who.name} size="size-9 text-[12.5px] font-extrabold" />
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-extrabold">{i.who.name.split(" ")[0]}</span>
              <span className="block truncate text-[12px] font-semibold text-muted">{i.who.sub}</span>
            </span>
            {i.who.ask && (
              <a href={i.who.ask} className="rounded-full bg-white px-3.5 py-2 text-[13px] font-extrabold shadow-[0_1px_2px_rgba(20,20,10,0.06)]">
                Text
              </a>
            )}
            {i.who.call ? (
              <a href={i.who.call} className="grid size-10 place-items-center rounded-full bg-ink text-white" aria-label={`Call ${i.who.name}`}>
                <Phone size={17} aria-hidden />
              </a>
            ) : (
              !i.who.ask && <span className="text-[12px] font-semibold text-muted">No phone</span>
            )}
          </div>
        )}
        {i.actions.length > 0 && (
          <div className="mt-3 flex gap-2">
            {i.actions.map((a, n) => (
              <Action key={n} a={a} />
            ))}
          </div>
        )}
      </article>
    </SwipeCard>
  );
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ msg?: string; error?: string }> }) {
  const me = await requireProfile("manager");
  const { msg, error } = await searchParams;
  const now = new Date(nowMs());
  const [managed, all] = await Promise.all([listManagedStoreIds(me.id, me.role), listStores()]);
  const stores = sortStores(all.filter((s) => s.active && managed.has(s.id)));
  const inbox = await loadInbox(me, stores, all, managed, now);
  const { items, strip, briefing, payday, kpis } = inbox;
  const open = strip.filter((s) => s.who !== "—").length;
  const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" }).format(now);
  const reds = items.filter((i) => i.tone !== "blue").length;

  return (
    <>
      <AutoRefresh renderedAt={now.getTime()} seconds={90} />
      <Notice msg={msg} error={error} />
      <div>
        <p className="flex items-center gap-2 text-[13px] font-bold text-muted">
          <span className="live-dot" aria-hidden />
          {dayLabel}
        </p>
        <h1 className="mt-1.5 font-heading text-[31px] leading-[1.08] font-extrabold">
          {greeting(now)}, {me.full_name.split(" ")[0]}.
          <br />
          {items.length === 0 ? (
            <span className="text-ok">Nothing needs you.</span>
          ) : (
            <span className={reds ? "text-[#d92d20]" : "text-faint"}>
              {items.length} thing{items.length === 1 ? "" : "s"} need{items.length === 1 ? "s" : ""} you.
            </span>
          )}
        </h1>
      </div>

      {briefing && (
        <section className="rounded-[26px] bg-ink p-[18px] text-white">
          <p className="text-[12px] font-extrabold tracking-[0.07em] text-faint uppercase">☾ Last night · {formatDay(briefing.date)}</p>
          <h2 className="mt-1.5 font-heading text-[22px] leading-tight font-extrabold">
            {briefing.closed === briefing.stores ? `All ${briefing.stores} stores closed.` : `${briefing.closed} of ${briefing.stores} stores closed.`}
            <br />
            {briefing.clean === briefing.closed ? (briefing.closed ? "Every close was clean." : "") : `${briefing.clean} clean, ${briefing.closed - briefing.clean} to look at.`}
          </h2>
          <div className="mt-3 flex gap-6">
            <div>
              <p className="font-heading text-[20px] font-extrabold">{formatCents(briefing.scratchCents)}</p>
              <p className="text-[11.5px] font-bold text-faint">Scratch sold</p>
            </div>
            <div>
              <p className="font-heading text-[20px] font-extrabold">
                {briefing.closed}/{briefing.stores}
              </p>
              <p className="text-[11.5px] font-bold text-faint">Closed</p>
            </div>
            <div>
              <p className="font-heading text-[20px] font-extrabold">{briefing.lastAt ? formatTime(briefing.lastAt) : "—"}</p>
              <p className="text-[11.5px] font-bold text-faint">Last close</p>
            </div>
          </div>
          <ul className="mt-3 border-t border-[#2a2f37]">
            {briefing.rows.map((r) => (
              <li key={r.storeId}>
                <Link href={`/stores/${r.storeId}`} className="flex items-center gap-2 border-b border-[#1f242b] py-2 text-[13.5px] font-bold last:border-0">
                  <span className="size-2 rounded-full" style={{ background: r.dot }} />
                  {r.name}
                  {r.who && (
                    <span className="text-[12.5px] font-semibold text-faint">
                      {r.who}
                      {r.at ? ` ${formatTime(r.at)}` : ""}
                    </span>
                  )}
                  <span
                    className={`ml-auto font-extrabold ${r.status === "clean" ? "text-[#75e0a7]" : r.status === "short" ? "text-[#fda29b]" : r.status === "check" ? "text-[#fdb022]" : "text-faint"}`}
                  >
                    {r.status === "clean" ? `✓ ${r.note}` : r.note}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <nav className="-mx-5 -mt-2 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" aria-label="Stores">
        {strip.map((s) => (
          <Link
            key={s.id}
            href={`/stores/${s.id}`}
            className="flex shrink-0 items-center gap-2 rounded-full bg-white py-[5px] pr-3.5 pl-[5px] shadow-[0_1px_2px_rgba(20,20,10,0.06)] active:opacity-80"
          >
            <span className="rounded-full p-[2px]" style={{ boxShadow: `0 0 0 2px ${s.tone === "red" ? "#f04438" : s.tone === "amber" ? "#f79009" : s.dot}` }}>
              {s.whoId ? (
                <Avatar id={s.whoId} name={s.who} size="size-7 text-[11px] font-extrabold" />
              ) : (
                <span className="grid size-7 place-items-center rounded-full bg-[#fef3f2] text-[13px] font-extrabold text-[#b42318]">!</span>
              )}
            </span>
            <span className="leading-tight">
              <span className="block text-[13.5px] font-extrabold">{s.name}</span>
              <span className={`block text-[11.5px] font-semibold ${s.whoId ? "text-muted" : "text-[#b42318]"}`}>{s.whoId ? s.who : "nobody on"}</span>
            </span>
          </Link>
        ))}
      </nav>

      {items.length > 0 ? (
        <section className="-mt-1 flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="eyebrow">{briefing ? `Needs you · ${items.length}` : "Needs you"}</h2>
            <span className="text-[12px] font-semibold text-muted">Swipe → clear · ← tomorrow</span>
          </div>
          {items.map((i) => (
            <Card key={i.key} i={i} />
          ))}
        </section>
      ) : (
        <section className="flex flex-col items-center pt-6 text-center">
          <span className="grid size-24 place-items-center rounded-full bg-[#ecfdf3] text-[44px] font-extrabold text-ok shadow-[0_0_0_10px_#f6fef9]">✓</span>
          <h2 className="mt-6 font-heading text-[24px] font-extrabold tracking-[-0.02em]">All good. Nothing needs you.</h2>
          <p className="mt-1.5 text-[14px] font-semibold text-muted">
            {kpis.withShifts && kpis.covered === kpis.withShifts ? "Every store is covered tonight." : `${open} store${open === 1 ? "" : "s"} open right now.`}
          </p>
          <div className="mt-6 grid w-full grid-cols-3 gap-2 text-left">
            <div className="card px-3 py-3">
              <p className="font-heading text-[19px] font-extrabold">{formatCents(kpis.scratchCents)}</p>
              <p className="text-[11.5px] font-bold text-muted">Scratch last night</p>
            </div>
            <div className="card px-3 py-3">
              <p className="font-heading text-[19px] font-extrabold">{kpis.bestStreak?.n ?? "—"}</p>
              <p className="text-[11.5px] font-bold text-muted">{kpis.bestStreak ? `Clean nights · ${kpis.bestStreak.name}` : "Clean streak"}</p>
            </div>
            <div className="card px-3 py-3">
              <p className="font-heading text-[19px] font-extrabold">
                {kpis.covered}/{kpis.withShifts}
              </p>
              <p className="text-[11.5px] font-bold text-muted">Closes covered</p>
            </div>
          </div>
        </section>
      )}

      {payday && (
        <SwipeCard itemKey={payday.key}>
        <Link href="/settings/employees/pay" className="card flex items-center gap-3 px-4 py-3.5 active:bg-canvas">
          <span className="text-[22px]" aria-hidden>
            💵
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14.5px] font-extrabold">Payroll for {payday.label} is ready</span>
            <span className="block text-[12.5px] font-semibold text-muted">
              {payday.hours} h{payday.payCents != null ? ` · ${formatCents(payday.payCents)}` : ""}
              {payday.missingRates ? ` · ${payday.missingRates} without a pay rate` : ""}
            </span>
          </span>
          <span className="rounded-full bg-[#efeeea] px-3.5 py-2 text-[13px] font-extrabold">Review</span>
        </Link>
        </SwipeCard>
      )}

      <Link href="/messages" className="-mt-2 self-center text-[13.5px] font-bold text-muted">
        All requests, open and done ›
      </Link>

      <MyShift me={me} stores={all.filter((s) => s.active)} />
    </>
  );
}
