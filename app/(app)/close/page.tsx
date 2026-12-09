import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { listStores } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { startClose } from "./actions";

/** The Close tab: straight into your store's close when you're clocked in, else pick a store. */
export default async function CloseTab() {
  const me = await requireProfile();
  const supabase = await createClient();
  const [stores, entry, drafts] = await Promise.all([
    listStores(),
    supabase.from("time_entries").select("store_id").eq("user_id", me.id).is("clock_out", null).maybeSingle(),
    supabase.from("closes").select("id, store_id, current_step").eq("status", "draft"),
  ]);
  const draftByStore = new Map((drafts.data ?? []).map((d) => [d.store_id as string, d]));
  const at = entry.data?.store_id as string | undefined;
  const draftHere = at ? draftByStore.get(at) : undefined;
  if (draftHere) redirect(`/close/${draftHere.id}/${draftHere.current_step}`);

  const active = stores.filter((s) => s.active);
  const list = at ? active.filter((s) => s.id === at) : [...active].sort((a, b) => Number(b.id === me.home_store_id) - Number(a.id === me.home_store_id));
  return (
    <>
      <h1 className="font-heading text-[28px] leading-tight font-bold">Close</h1>
      {!at && <p className="text-muted">You&apos;re not clocked in. Starting a close clocks you in at that store.</p>}
      <div className="flex flex-col gap-3">
        {list.map((s, i) => {
          const d = draftByStore.get(s.id);
          return (
            <form key={s.id} action={startClose}>
              <input type="hidden" name="store_id" value={s.id} />
              <input type="hidden" name="close_id" value={d?.id ?? crypto.randomUUID()} />
              <button className={i === 0 ? "btn-primary w-full text-xl" : "btn-secondary w-full"}>
                {d ? "Continue close" : "Close my shift"} · {s.name}
              </button>
            </form>
          );
        })}
        {list.length === 0 && <p className="text-muted">No stores yet. Ask your manager.</p>}
      </div>
      {me.role === "shift_lead" && (
        <Link href="/bins" className="btn-ghost -ml-3 self-start">Scratch bins (activate packs)</Link>
      )}
    </>
  );
}
