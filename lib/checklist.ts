import "server-only";
import { createClient } from "./supabase/server";

export type ChecklistTask = { id: string; label: string };

/** Active closing tasks for the store, and which are ticked on this close. */
export async function getClosingChecklist(closeId: string, storeId: string) {
  const supabase = await createClient();
  const [tasks, ticks] = await Promise.all([
    supabase
      .from("checklist_tasks")
      .select("id, label")
      .eq("kind", "closing")
      .eq("active", true)
      .or(`store_id.is.null,store_id.eq.${storeId}`)
      .order("sort_order")
      .order("created_at"),
    supabase.from("checklist_ticks").select("task_id").eq("close_id", closeId),
  ]);
  return {
    tasks: (tasks.data ?? []) as ChecklistTask[],
    done: new Set((ticks.data ?? []).map((t) => t.task_id as string)),
  };
}
