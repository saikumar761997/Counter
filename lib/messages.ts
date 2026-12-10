import "server-only";
import { createClient } from "./supabase/server";
import { isMessageTag, type MessageTag } from "./message-tags";

export type Reply = { id: string; author_id: string; body: string; created_at: string };
export type MessageRow = {
  id: string;
  store_id: string;
  author_id: string;
  body: string;
  tags: MessageTag[];
  created_at: string;
  seen_at: string | null;
  seen_by: string | null;
  done_at: string | null;
  done_by: string | null;
  bumps: number;
  last_bumped_at: string | null;
  photos: { path: string; url: string | null }[];
  replies: Reply[];
};

type Raw = Omit<MessageRow, "photos" | "tags" | "replies"> & { photo_paths: string[]; tags: string[] };

const COLS = "id, store_id, author_id, body, photo_paths, tags, created_at, seen_at, seen_by, done_at, done_by, bumps, last_bumped_at";

/** Load requests (RLS decides whose), their replies, and sign photo links for an hour. */
export async function loadMessages(opts: {
  storeIds?: string[];
  status?: "open" | "done" | "all";
  authorId?: string;
  /** Requests I sent or closed. */
  mineId?: string;
  limit?: number;
}): Promise<MessageRow[]> {
  const supabase = await createClient();
  if (opts.storeIds && !opts.storeIds.length) return [];
  let q = supabase
    .from("owner_messages")
    .select(COLS)
    .order(opts.status === "done" ? "done_at" : "created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (opts.storeIds) q = q.in("store_id", opts.storeIds);
  if (opts.status === "open") q = q.is("done_at", null);
  if (opts.status === "done") q = q.not("done_at", "is", null);
  if (opts.authorId) q = q.eq("author_id", opts.authorId);
  if (opts.mineId) q = q.or(`author_id.eq.${opts.mineId},done_by.eq.${opts.mineId}`);
  const { data } = await q;
  const rows = (data ?? []) as Raw[];
  if (!rows.length) return [];
  const paths = rows.flatMap((r) => r.photo_paths);
  const [signed, replies] = await Promise.all([
    paths.length ? supabase.storage.from("message-photos").createSignedUrls(paths, 3600) : null,
    supabase
      .from("owner_message_replies")
      .select("id, message_id, author_id, body, created_at")
      .in("message_id", rows.map((r) => r.id))
      .order("created_at"),
  ]);
  const urlOf = new Map((signed?.data ?? []).map((s) => [s.path, s.signedUrl]));
  const repliesOf = new Map<string, Reply[]>();
  for (const r of (replies.data ?? []) as (Reply & { message_id: string })[]) {
    repliesOf.set(r.message_id, [...(repliesOf.get(r.message_id) ?? []), r]);
  }
  return rows.map(({ photo_paths, tags, ...r }) => ({
    ...r,
    tags: tags.filter(isMessageTag),
    photos: photo_paths.map((p) => ({ path: p, url: urlOf.get(p) ?? null })),
    replies: repliesOf.get(r.id) ?? [],
  }));
}

/** New, or ★ bumped since the owner last looked. */
export function needsLook(m: Pick<MessageRow, "done_at" | "seen_at" | "last_bumped_at">): boolean {
  if (m.done_at) return false;
  return !m.seen_at || (!!m.last_bumped_at && m.last_bumped_at > m.seen_at);
}

/** New/bumped first, then broken things, then most ★, then latest activity. */
export function sortForOwner(rows: MessageRow[]): MessageRow[] {
  const activity = (m: MessageRow) => (m.last_bumped_at && m.last_bumped_at > m.created_at ? m.last_bumped_at : m.created_at);
  return [...rows].sort(
    (a, b) =>
      Number(needsLook(b)) - Number(needsLook(a)) ||
      Number(b.tags.includes("urgent")) - Number(a.tags.includes("urgent")) ||
      b.bumps - a.bumps ||
      activity(b).localeCompare(activity(a)),
  );
}
