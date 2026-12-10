"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { tagMessage } from "@/lib/message-tags";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i;

/** Called from the Message owner box after any photos are uploaded. */
export async function sendMessage(input: { storeId: string; body: string; photoPaths: string[] }): Promise<{ error?: string }> {
  const me = await requireProfile();
  const body = (input.body ?? "").trim();
  const paths = (input.photoPaths ?? []).slice(0, 6);
  if (!UUID.test(input.storeId)) return { error: "Pick a store." };
  if (!body && !paths.length) return { error: "Type a message or add a photo." };
  if (body.length > 1000) return { error: "Keep it under 1,000 characters." };
  if (paths.some((p) => !PHOTO.test(p) || !p.startsWith(`${me.org_id}/${input.storeId}/`))) return { error: "Photo didn't upload. Try again." };
  const supabase = await createClient();
  const { error } = await supabase.from("owner_messages").insert({
    org_id: me.org_id,
    store_id: input.storeId,
    author_id: me.id,
    body,
    photo_paths: paths,
    tags: tagMessage(body, paths.length),
  });
  if (error) return { error: "Couldn't send. Check your signal and try again." };
  revalidatePath("/messages");
  revalidatePath("/now");
  return {};
}

/** Owner/manager taps "Got it". */
export async function markMessageSeen(form: FormData) {
  await requireProfile("manager");
  const id = String(form.get("message_id") ?? "");
  const back = String(form.get("back") ?? "/now");
  const to = back.startsWith("/") && !back.startsWith("//") ? back : "/now";
  if (UUID.test(id)) {
    const supabase = await createClient();
    await supabase.rpc("mark_message_seen", { p_message: id });
  }
  revalidatePath("/now");
  revalidatePath("/messages");
  redirect(to);
}
