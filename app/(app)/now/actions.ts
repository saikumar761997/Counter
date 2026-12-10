"use server";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays } from "@/lib/pay";
import { businessDate, localToIso } from "@/lib/business-date";

/** Swipe right hides a card for good (its key changes when the problem does); swipe left brings it back tomorrow at 5 AM. */
export async function hideInboxItem(key: string, mode: "hide" | "tomorrow"): Promise<void> {
  await requireProfile("manager");
  if (!key || key.length > 200) return;
  const now = new Date();
  const until =
    mode === "tomorrow"
      ? (localToIso(addDays(businessDate(now), 1), "05:00") ?? new Date(now.getTime() + 86_400_000).toISOString())
      : new Date(now.getTime() + 30 * 86_400_000).toISOString();
  const supabase = await createClient();
  await supabase.from("inbox_hidden").upsert({ item_key: key, until }, { onConflict: "user_id,item_key" });
  revalidatePath("/now");
}

/** Swipe right on a request: done, like tapping Done. */
export async function doneFromInbox(messageId: string): Promise<void> {
  await requireProfile("manager");
  const supabase = await createClient();
  await supabase.rpc("set_request_done", { p_message: messageId, p_done: true });
  revalidatePath("/now");
  revalidatePath("/messages");
}
