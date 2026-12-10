import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Stat, StoreHealth, StoreNeed } from "@/lib/store-health";

export const STAT_CLS: Record<Stat["tone"], string> = {
  ok: "text-ok",
  red: "text-[#d92d20]",
  amber: "text-[#b54708]",
  plain: "text-ink",
};

export function StatusPill({ status }: { status: StoreHealth["status"] }) {
  const cls = status.tone === "ok" ? "bg-[#ecfdf3] text-ok" : status.tone === "blue" ? "bg-[#eef4ff] text-accent" : "bg-[#f2f4f7] text-muted";
  return (
    <span className={`pill ${cls}`}>
      <span className="size-1.5 rounded-full bg-current" />
      {status.text}
    </span>
  );
}

/** Seven little bars, newest on the right: green = clean close. A team number, never per person. */
export function StreakBar({ recent, streak }: { recent: boolean[]; streak: number }) {
  if (!recent.length) return null;
  const last7 = recent.slice(0, 7).reverse();
  return (
    <div className="flex items-center gap-1 text-[12px] font-semibold text-muted">
      {Array.from({ length: 7 - last7.length }, (_, i) => (
        <i key={`e${i}`} className="h-1.5 w-3.5 rounded-full bg-[#e4e7ec]" />
      ))}
      {last7.map((clean, i) => (
        <i key={i} className={`h-1.5 w-3.5 rounded-full ${clean ? "bg-[#12b76a]" : "bg-[#fda29b]"}`} />
      ))}
      <span className="ml-1.5">
        {streak >= 2 ? `${streak} clean nights in a row` : streak === 1 ? "Clean last night" : "Last 7 closes"}
      </span>
    </div>
  );
}

const NEED_CLS = { red: "bg-[#fef3f2] text-[#b42318]", amber: "bg-[#fffaeb] text-[#b54708]" };
const NEED_BTN = { red: "bg-[#d92d20] text-white", amber: "bg-ink text-white" };

export function NeedRow({ n, compact }: { n: StoreNeed; compact?: boolean }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{n.title}</span>
        {n.sub && !compact && <span className="block text-[12.5px] font-semibold opacity-80">{n.sub}</span>}
      </span>
      {n.action && <span className={`shrink-0 rounded-[9px] px-3 py-1.5 text-[12.5px] font-bold ${NEED_BTN[n.tone]}`}>{n.action.label}</span>}
    </>
  );
  const cls = `flex items-center gap-2 rounded-xl px-3 py-2.5 text-[14px] ${NEED_CLS[n.tone]}`;
  return n.action ? (
    <Link href={n.action.href} className={`${cls} active:opacity-80`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function SectionHead({ title, href, link }: { title: string; href?: string; link?: string }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between">
      <h2 className="section-title">{title}</h2>
      {href && (
        <Link href={href} className="flex items-center text-[13px] font-semibold text-muted">
          {link}
          <ChevronRight size={14} aria-hidden />
        </Link>
      )}
    </div>
  );
}
