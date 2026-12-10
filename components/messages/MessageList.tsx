import { Check, CheckCheck } from "lucide-react";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { TAG_LABEL, type MessageTag } from "@/lib/message-tags";
import type { MessageRow } from "@/lib/messages";
import { markMessageSeen } from "@/app/(app)/messages/actions";

const TAG_CLS: Record<MessageTag, string> = {
  urgent: "bg-[#fef3f2] text-[#d92d20]",
  stock: "bg-[#fffaeb] text-amber",
  delivery: "bg-[#ecfdf3] text-ok",
  photo: "bg-[#eef4ff] text-accent",
};

/** "2:59 PM" today, "Wed, Dec 9 2:59 PM" before that. */
function when(iso: string): string {
  return businessDate(iso) === businessDate(new Date().toISOString()) ? formatTime(iso) : `${formatDay(iso)} ${formatTime(iso)}`;
}

/**
 * One list for both sides. Owner view: who, which store, tags and a Got it button.
 * Cashier view: just their message and whether the owner has seen it.
 */
export function MessageList({
  rows,
  owner,
  storeName,
  personName,
  back,
}: {
  rows: MessageRow[];
  owner: boolean;
  storeName: Map<string, string>;
  personName: Map<string, string>;
  back?: string;
}) {
  return (
    <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
      {rows.map((m) => (
        <li key={m.id} className="flex flex-col gap-2 px-4 py-3.5">
          {owner && (
            <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
              <span className="truncate">
                <span className="font-semibold text-ink">{personName.get(m.author_id)?.split(" ")[0] ?? "Someone"}</span> ·{" "}
                {storeName.get(m.store_id) ?? "Store"} · {when(m.created_at)}
              </span>
              {m.tags.length > 0 && (
                <span className="flex shrink-0 gap-1">
                  {m.tags.map((t) => (
                    <span key={t} className={`pill ${TAG_CLS[t]}`}>
                      {TAG_LABEL[t]}
                    </span>
                  ))}
                </span>
              )}
            </div>
          )}
          {m.body && <p className="whitespace-pre-wrap font-medium">{m.body}</p>}
          {m.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {m.photos.map((p, i) =>
                p.url ? (
                  <a key={p.path} href={p.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={`Photo ${i + 1}`} className="size-20 rounded-lg object-cover" />
                  </a>
                ) : null,
              )}
            </div>
          )}
          {owner ? (
            m.seen_at ? (
              <p className="flex items-center gap-1 text-[13px] text-muted">
                <Check size={14} aria-hidden /> Got it · {personName.get(m.seen_by ?? "")?.split(" ")[0] ?? ""} {when(m.seen_at)}
              </p>
            ) : (
              <form action={markMessageSeen} className="self-start">
                <input type="hidden" name="message_id" value={m.id} />
                <input type="hidden" name="back" value={back ?? "/now"} />
                <button className="btn-secondary min-h-10 px-4 text-sm">
                  <Check size={16} aria-hidden /> Got it
                </button>
              </form>
            )
          ) : (
            <p className={`flex items-center gap-1 text-[13px] ${m.seen_at ? "font-semibold text-ok" : "text-muted"}`}>
              {m.seen_at ? <CheckCheck size={15} aria-hidden /> : <Check size={14} aria-hidden />}
              {m.seen_at ? `Owner saw it · ${when(m.seen_at)}` : `Sent · ${when(m.created_at)}`}
              {!m.seen_at && storeName.size > 1 ? ` · ${storeName.get(m.store_id) ?? ""}` : ""}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
