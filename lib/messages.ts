import "server-only";
import { createClient } from "./supabase/server";
import { isMessageTag, type MessageTag } from "./message-tags";

export type MessageRow = {
  id: string;
  store_id: string;
  author_id: string;
  body: string;
  tags: MessageTag[];
  created_at: string;
  seen_at: string | null;
  seen_by: string | null;
  photos: { path: string; url: string | null }[];
};

type Raw = Omit<MessageRow, "photos" | "tags"> & { photo_paths: string[]; tags: string[] };

/** Load messages (RLS decides whose) and sign their photo links for an hour. */
export async function loadMessages(opts: { storeIds?: string[]; unseenOnly?: boolean; authorId?: string; limit?: number }): Promise<MessageRow[]> {
  const supabase = await createClient();
  if (opts.storeIds && !opts.storeIds.length) return [];
  let q = supabase
    .from("owner_messages")
    .select("id, store_id, author_id, body, photo_paths, tags, created_at, seen_at, seen_by")
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (opts.storeIds) q = q.in("store_id", opts.storeIds);
  if (opts.unseenOnly) q = q.is("seen_at", null);
  if (opts.authorId) q = q.eq("author_id", opts.authorId);
  const { data } = await q;
  const rows = (data ?? []) as Raw[];
  const paths = rows.flatMap((r) => r.photo_paths);
  const signed = paths.length ? ((await supabase.storage.from("message-photos").createSignedUrls(paths, 3600)).data ?? []) : [];
  const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));
  return rows.map(({ photo_paths, tags, ...r }) => ({
    ...r,
    tags: tags.filter(isMessageTag),
    photos: photo_paths.map((p) => ({ path: p, url: urlOf.get(p) ?? null })),
  }));
}

/** Urgent first, then newest. */
export function sortForOwner(rows: MessageRow[]): MessageRow[] {
  return [...rows].sort((a, b) => Number(b.tags.includes("urgent")) - Number(a.tags.includes("urgent")) || b.created_at.localeCompare(a.created_at));
}
