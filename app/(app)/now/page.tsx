import Link from "next/link";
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
  plain: "bg-[#f2f4f7] text-ink",
};
const btn = (style?: string) => `flex min-h-10 flex-1 items-center justify-center rounded-xl px-3 text-[13.5px] font-extrabold ${BTN[style ?? "plain"]}`;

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
  const tone = i.tone === "red" ? "#d92d20" : i.tone === "amber" ? "#f79009" : "#98a2b3";
  return (
    <SwipeCard itemKey={i.key} messageId={i.swipeDone?.messageId}>
      <article className="card relative overflow-hidden px-4 py-3.5" style={{ boxShadow: `inset 3px 0 0 ${tone}, 0 1px 2px rgba(16,24,40,.05)` }}>
        <div className="flex gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[12px] font-bold text-muted">
              <span className="size-2 shrink-0 rounded-full" style={{ background: i.dot }} />
              <Link href={`/stores/${i.storeId}`} className="truncate">
                {i.context}
              </Link>
              {i.when && <span className="ml-auto shrink-0 font-semibold text-faint">{i.when}</span>}
            </p>
            <h3 className="mt-1.5 text-[16px] leading-snug font-extrabold tracking-[-0.01em]">{i.title}</h3>
            {i.why && <p className="mt-0.5 text-[13px] font-semibold text-[#475467]">{i.why}</p>}
          </div>
          {i.photo && (
            <a href={i.photo} target="_blank" rel="noreferrer" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.photo} alt="Photo from the store" className="size-14 rounded-xl object-cover" />
            </a>
          )}
        </div>
        {i.who && (
          <div className="mt-2.5 flex items-center gap-2.5 rounded-2xl border-[1.5px] border-[#abefc6] bg-[#f6fef9] px-2.5 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#dcfae6] text-[12px] font-extrabold text-ok">{i.who.name.charAt(0)}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-extrabold">{i.who.name.split(" ")[0]}</span>
              <span className="block truncate text-[12px] font-semibold text-[#475467]">{i.who.sub}</span>
            </span>
            {i.who.call && (
              <a href={i.who.call} className="grid size-9 place-items-center rounded-xl bg-white text-[15px]" aria-label={`Call ${i.who.name}`}>
                📞
              </a>
            )}
            {i.who.ask ? (
              <a href={i.who.ask} className="rounded-xl bg-ink px-3.5 py-2 text-[13px] font-extrabold text-white">
                Ask
              </a>
            ) : (
              <span className="text-[12px] font-semibold text-muted">No phone</span>
            )}
          </div>
        )}
        {i.actions.length > 0 && (
          <div className="mt-2.5 flex gap-2">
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
      <div className="-mt-2">
        <p className="text-[13px] font-bold text-muted">
          {dayLabel} · {greeting(now)}, {me.full_name.split(" ")[0]}
        </p>
        {!briefing && (
          <h1 className="mt-1 font-heading text-[27px] leading-[1.15] font-extrabold tracking-[-0.025em]">
            {items.length === 0 ? (
              <span className="text-ok">All good.</span>
            ) : (
              <>
                <span className={reds ? "text-[#d92d20]" : "text-ink"}>
                  {items.length} thing{items.length === 1 ? "" : "s"}
                </span>{" "}
                need{items.length === 1 ? "s" : ""} you.
              </>
            )}
            <br />
            {items.length === 0 ? "Nothing needs you." : "Everything else is fine."}
          </h1>
        )}
      </div>

      {briefing && (
        <section className="-mt-2 rounded-[22px] bg-ink p-4 text-white">
          <p className="text-[12px] font-extrabold tracking-[0.07em] text-faint uppercase">☾ Last night · {formatDay(briefing.date)}</p>
          <h1 className="mt-1.5 font-heading text-[22px] leading-tight font-extrabold tracking-[-0.02em]">
            {briefing.closed === briefing.stores ? `All ${briefing.stores} stores closed.` : `${briefing.closed} of ${briefing.stores} stores closed.`}
            <br />
            {briefing.clean === briefing.closed ? (briefing.closed ? "Every close was clean." : "") : `${briefing.clean} clean, ${briefing.closed - briefing.clean} to look at.`}
          </h1>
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

      <nav className="-mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Stores">
        {strip.map((s) => (
          <Link
            key={s.id}
            href={`/stores/${s.id}`}
            className={`min-w-[64px] flex-1 rounded-[14px] px-2 py-2 text-center shadow-[0_1px_2px_rgba(16,24,40,0.06)] ${s.tone === "red" ? "bg-[#fef3f2]" : "bg-white"}`}
          >
            <span className={`flex items-center justify-center gap-1 text-[12.5px] font-extrabold ${s.tone === "red" ? "text-[#b42318]" : ""}`}>
              <i className={`size-[7px] shrink-0 rounded-full ${s.tone === "red" ? "bg-[#f04438]" : s.tone === "amber" ? "bg-[#f79009]" : "bg-[#12b76a]"}`} />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="block truncate text-[10.5px] font-bold text-muted">{s.who}</span>
          </Link>
        ))}
      </nav>

      {items.length > 0 ? (
        <section className="-mt-1 flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-[12px] font-extrabold tracking-[0.07em] text-faint uppercase">{briefing ? `Needs you · ${items.length}` : "Needs you"}</h2>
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
          <span className="rounded-xl bg-[#f2f4f7] px-3 py-2 text-[13px] font-extrabold">Review</span>
        </Link>
        </SwipeCard>
      )}

      <MyShift me={me} stores={all.filter((s) => s.active)} />
    </>
  );
}
