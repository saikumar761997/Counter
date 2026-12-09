import { createClient } from "@/lib/supabase/server";

/** Balanced closes in a row at a store, newest first. A team number, never per person. */
export async function storeStreak(storeId: string): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("closes")
    .select("balanced")
    .eq("store_id", storeId)
    .eq("status", "submitted")
    .order("submitted_at", { ascending: false })
    .limit(100);
  let n = 0;
  for (const c of data ?? []) {
    if (!c.balanced) break;
    n++;
  }
  return n;
}

/** Friendly line for a streak, or null when there's nothing worth saying yet. */
export function streakLine(store: string, n: number): { title: string; sub: string } | null {
  if (n < 2) return null;
  const sub =
    n >= 30 ? "A whole month of clean closes. Amazing, team." : n >= 14 ? "Two weeks strong. Nice work, team." : n >= 7 ? "A full week clean. Nice work, team." : "Team streak. Keep it going.";
  return { title: `${store}: ${n} clean closes in a row`, sub };
}
