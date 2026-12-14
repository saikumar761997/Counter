import Link from "next/link";
import type { InboxAction } from "@/lib/inbox";
import { managerClockOut, reviewTimeEdit } from "@/app/(app)/time/actions";
import { setRequestDone } from "@/app/(app)/messages/actions";

const BTN: Record<string, string> = {
  primary: "bg-ink text-white",
  red: "bg-[#d92d20] text-white",
  green: "bg-ok text-white",
  plain: "bg-[#efeeea] text-ink",
};
export const btn = (style?: string) => `flex min-h-11 flex-1 items-center justify-center rounded-2xl px-3 text-[14px] font-extrabold transition active:scale-[0.98] ${BTN[style ?? "plain"]}`;

export function Action({ a }: { a: InboxAction }) {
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

