"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { tagMessage } from "@/lib/message-tags";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i;

function backTo(form: FormData, fallback: string): string {
  const back = String(form.get("back") ?? "");
  return back.startsWith("/") && !back.startsWith("//") ? back : fallback;
}
function go(path: string, params?: Record<string, string>): never {
  redirect(params ? `${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(params).toString()}` : path);
}
function refresh() {
  revalidatePath("/now");
  revalidatePath("/messages");
  revalidatePath("/stores", "layout");
}

/** Called from the Message owner box after any photos are uploaded. */
export async function sendMessage(input: { storeId: string; body: string; photoPaths: string[] }): Promise<{ error?: string; id?: string }> {
  const me = await requireProfile();
  const body = (input.body ?? "").trim();
  const paths = (input.photoPaths ?? []).slice(0, 6);
  if (!UUID.test(input.storeId)) return { error: "Pick a store." };
  if (!body && !paths.length) return { error: "Type a message or add a photo." };
  if (body.length > 1000) return { error: "Keep it under 1,000 characters." };
  if (paths.some((p) => !PHOTO.test(p) || !p.startsWith(`${me.org_id}/${input.storeId}/`))) return { error: "Photo didn't upload. Try again." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("owner_messages")
    .insert({
      org_id: me.org_id,
      store_id: input.storeId,
      author_id: me.id,
      body,
      photo_paths: paths,
      tags: tagMessage(body, paths.length),
    })
    .select("id")
    .single();
  if (error) return { error: "Couldn't send. Check your signal and try again." };
  refresh();
  return { id: data.id as string };
}

/** Undo right after Send (from the Message owner box). */
export async function undoMessage(id: string): Promise<{ error?: string }> {
  await requireProfile();
  if (!UUID.test(id)) return { error: "Couldn't undo." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_request", { p_message: id });
  refresh();
  return error ? { error: "Couldn't undo. Delete it from the list below." } : {};
}

/** Staff: delete my own request while it's open and the owner hasn't replied. */
export async function deleteMyRequest(form: FormData) {
  await requireProfile();
  const id = String(form.get("message_id") ?? "");
  const to = backTo(form, "/messages");
  if (!UUID.test(id)) go(to);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_request", { p_message: id });
  refresh();
  if (error?.message.includes("Already done")) go(to, { msg: await alreadyDoneLine(id) });
  if (error) go(to, { error: error.message.includes("replied") ? "The owner already replied, so it can't be deleted. Tap Done if it's finished." : "Couldn't delete it. Try again." });
  go(to, { msg: "Deleted." });
}

/** Someone closed it while this screen was open: say who, and what the owner wrote last. */
async function alreadyDoneLine(id: string): Promise<string> {
  const supabase = await createClient();
  const [{ data: m }, { data: reply }] = await Promise.all([
    supabase.from("owner_messages").select("done_by, done:profiles!owner_messages_done_by_fkey(full_name, role)").eq("id", id).maybeSingle(),
    supabase.from("owner_message_replies").select("body").eq("message_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const done = (m as { done: { full_name: string; role: string } | null } | null)?.done;
  const who = !done || done.role === "owner" || done.role === "hr" || done.role === "manager" ? "The owner" : done.full_name.split(" ")[0];
  return `${who} already marked this done${reply?.body ? `: “${reply.body}”` : "."}`;
}

/** Staff: ★ Still needed, instead of sending the same request again. */
export async function bumpRequest(form: FormData) {
  await requireProfile();
  const id = String(form.get("message_id") ?? "");
  const to = backTo(form, "/messages");
  if (!UUID.test(id)) go(to);
  const supabase = await createClient();
  const { error } = await supabase.rpc("bump_request", { p_message: id });
  refresh();
  if (error?.message.includes("already done")) go(to, { msg: await alreadyDoneLine(id) });
  if (error) go(to, { error: error.message.includes("hour") ? "Already starred in the last hour. The owner sees it." : "Couldn't star it. Try again." });
  go(to, { msg: "Starred. It's back on top for the owner." });
}

/** Owner/manager taps "Got it". */
export async function markMessageSeen(form: FormData) {
  await requireProfile("manager");
  const id = String(form.get("message_id") ?? "");
  if (UUID.test(id)) {
    const supabase = await createClient();
    await supabase.rpc("mark_message_seen", { p_message: id });
  }
  refresh();
  go(backTo(form, "/messages"));
}

/** Anyone at the store: Done. Owner/manager only: Reopen (checked in the database). */
export async function setRequestDone(form: FormData) {
  const me = await requireProfile();
  const id = String(form.get("message_id") ?? "");
  const done = String(form.get("done") ?? "1") === "1";
  if (UUID.test(id)) {
    const supabase = await createClient();
    await supabase.rpc("set_request_done", { p_message: id, p_done: done });
  }
  refresh();
  go(backTo(form, "/messages"), me.role === "cashier" || me.role === "shift_lead" ? { msg: "Marked done. Thanks!" } : undefined);
}

/** Owner/manager: reply on a request. "Reply & done" also closes it. */
export async function replyToRequest(form: FormData) {
  await requireProfile("manager");
  const id = String(form.get("message_id") ?? "");
  const body = String(form.get("body") ?? "").trim();
  const to = backTo(form, "/messages");
  if (!UUID.test(id)) go(to);
  if (!body) go(to, { error: "Write a reply first." });
  if (body.length > 500) go(to, { error: "Keep replies under 500 characters." });
  const supabase = await createClient();
  const { error } = await supabase.rpc("reply_to_request", { p_message: id, p_body: body });
  if (!error && form.get("and_done") === "1") await supabase.rpc("set_request_done", { p_message: id, p_done: true });
  refresh();
  if (error) go(to, { error: "Couldn't send the reply. Try again." });
  go(to);
}
