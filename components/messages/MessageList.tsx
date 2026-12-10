import { Check, CheckCheck, Star } from "lucide-react";
import { businessDate, formatDay, formatTime } from "@/lib/business-date";
import { TAG_LABEL, type MessageTag } from "@/lib/message-tags";
import { needsLook, type MessageRow } from "@/lib/messages";
import { bumpRequest, deleteMyRequest, markMessageSeen, replyToRequest, setRequestDone } from "@/app/(app)/messages/actions";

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
function nowMs(): number {
  return Date.now();
}
const first = (m: Map<string, string>, id: string | null) => m.get(id ?? "")?.split(" ")[0] ?? "";

function Hidden({ m, back }: { m: MessageRow; back: string }) {
  return (
    <>
      <input type="hidden" name="message_id" value={m.id} />
      <input type="hidden" name="back" value={back} />
    </>
  );
}

function Stars({ m }: { m: MessageRow }) {
  if (!m.bumps) return null;
  return (
    <span className="pill bg-[#fffaeb] text-amber">
      <Star size={12} fill="currentColor" aria-hidden /> {m.bumps}
    </span>
  );
}

/**
 * Requests to the owner, for both sides.
 * Owner/manager: who, store, tags, ★ count, replies, and Got it / Done / Reply.
 * Staff: the request, owner replies, where it stands, and ★ Still needed.
 */
export function MessageList({
  rows,
  owner,
  meId,
  storeName,
  personName,
  back = "/messages",
}: {
  rows: MessageRow[];
  owner: boolean;
  meId?: string;
  storeName: Map<string, string>;
  personName: Map<string, string>;
  back?: string;
}) {
  return (
    <ul className="card divide-y divide-[#f0f1f4] overflow-hidden">
      {rows.map((m) => {
        const fresh = owner && needsLook(m);
        const bumpedRecently = !!m.last_bumped_at && nowMs() - new Date(m.last_bumped_at).getTime() < 3_600_000;
        return (
          <li key={m.id} className={`flex flex-col gap-2 px-4 py-3.5 ${fresh ? "bg-[#fcfcfd]" : ""}`}>
            {owner ? (
              <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
                <span className="flex min-w-0 items-center gap-1.5">
                  {fresh && <i className="size-2 shrink-0 rounded-full bg-accent" aria-label="New" />}
                  <span className="truncate">
                    <span className="font-semibold text-ink">{first(personName, m.author_id) || "Someone"}</span> · {storeName.get(m.store_id) ?? "Store"} ·{" "}
                    {when(m.created_at)}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <Stars m={m} />
                  {m.tags.map((t) => (
                    <span key={t} className={`pill ${TAG_CLS[t]}`}>
                      {TAG_LABEL[t]}
                    </span>
                  ))}
                </span>
              </div>
            ) : (
              (m.author_id !== meId || m.bumps > 0) && (
                <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
                  <span className="truncate">
                    {m.author_id === meId ? "You" : first(personName, m.author_id) || "Someone"} · {storeName.get(m.store_id) ?? ""} · {when(m.created_at)}
                  </span>
                  <Stars m={m} />
                </div>
              )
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
            {owner && m.bumps > 0 && m.last_bumped_at && (
              <p className="text-[13px] font-medium text-amber">
                ★ Still needed · {m.bumps === 1 ? "once" : `${m.bumps} times`}, last {when(m.last_bumped_at)}
              </p>
            )}
            {m.replies.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {m.replies.map((r) => (
                  <li key={r.id} className="rounded-xl bg-[#f2f4f7] px-3 py-2 text-[15px]">
                    <span className="font-semibold">{owner ? first(personName, r.author_id) || "Owner" : "Owner"}:</span> {r.body}
                    <span className="ml-1.5 text-xs text-muted">{when(r.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}

            {owner ? (
              m.done_at ? (
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1 text-[13px] font-semibold text-ok">
                    <CheckCheck size={15} aria-hidden /> Done · {first(personName, m.done_by)} {when(m.done_at)}
                  </p>
                  <form action={setRequestDone}>
                    <Hidden m={m} back={back} />
                    <input type="hidden" name="done" value="0" />
                    <button className="min-h-9 px-2 text-[13px] font-semibold text-muted">Reopen</button>
                  </form>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {fresh && (
                      <form action={markMessageSeen}>
                        <Hidden m={m} back={back} />
                        <button className="btn-secondary min-h-10 px-4 text-sm">Got it</button>
                      </form>
                    )}
                    <form action={setRequestDone}>
                      <Hidden m={m} back={back} />
                      <input type="hidden" name="done" value="1" />
                      <button className="btn-secondary min-h-10 px-4 text-sm text-ok">
                        <Check size={16} aria-hidden /> Done
                      </button>
                    </form>
                    {!fresh && m.seen_at && (
                      <span className="text-[13px] text-muted">
                        Seen {when(m.seen_at)}
                      </span>
                    )}
                  </div>
                  <details className="group">
                    <summary className="cursor-pointer list-none text-sm font-semibold text-accent [&::-webkit-details-marker]:hidden">
                      <span className="group-open:hidden">Reply</span>
                    </summary>
                    <form action={replyToRequest} className="flex flex-col gap-2">
                      <Hidden m={m} back={back} />
                      <textarea
                        name="body"
                        rows={2}
                        maxLength={500}
                        required
                        placeholder="e.g. ordered, comes Tuesday"
                        className="field py-2.5 text-base"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button className="btn-secondary min-h-10 text-sm">Send reply</button>
                        <button name="and_done" value="1" className="btn-primary min-h-10 text-sm">Reply &amp; done</button>
                      </div>
                    </form>
                  </details>
                </>
              )
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <p className={`flex items-center gap-1 text-[13px] ${m.done_at || m.seen_at ? "font-semibold text-ok" : "text-muted"}`}>
                    {m.done_at ? <CheckCheck size={15} aria-hidden /> : <Check size={14} aria-hidden />}
                    {m.done_at
                      ? `Done${m.done_by === meId ? " by you" : m.done_by ? ` · ${first(personName, m.done_by)}` : ""} · ${when(m.done_at)}`
                      : m.seen_at
                        ? `Owner saw it · ${when(m.seen_at)}`
                        : `Sent${m.author_id === meId && !m.bumps ? ` · ${when(m.created_at)}` : ""}`}
                  </p>
                  {bumpedRecently && !m.done_at && <span className="text-[13px] font-medium text-amber">★ Starred {when(m.last_bumped_at!)}</span>}
                </div>
                {!m.done_at && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!bumpedRecently && (
                      <form action={bumpRequest}>
                        <Hidden m={m} back={back} />
                        <button className="btn-secondary min-h-10 gap-1.5 px-3.5 text-sm">
                          <Star size={15} aria-hidden /> Still needed
                        </button>
                      </form>
                    )}
                    <form action={setRequestDone}>
                      <Hidden m={m} back={back} />
                      <input type="hidden" name="done" value="1" />
                      <button className="btn-secondary min-h-10 gap-1.5 px-3.5 text-sm text-ok">
                        <Check size={15} aria-hidden /> Done
                      </button>
                    </form>
                    {m.author_id === meId && m.replies.length === 0 && (
                      <form action={deleteMyRequest} className="ml-auto">
                        <Hidden m={m} back={back} />
                        <button className="min-h-10 px-2 text-[13px] font-semibold text-muted">Delete</button>
                      </form>
                    )}
                  </div>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
