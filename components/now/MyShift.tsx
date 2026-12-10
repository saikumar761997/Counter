import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/auth";
import type { Store } from "@/lib/data";
import { formatTime } from "@/lib/business-date";
import { ClockIn } from "@/components/home/ClockIn";
import { startClose } from "@/app/(app)/close/actions";
import { clockOut } from "@/app/(app)/time/actions";

/** The owner works a counter too: clock in, close the shift, clock out. */
export async function MyShift({ me, stores }: { me: Profile; stores: Store[] }) {
  const supabase = await createClient();
  const { data } = await supabase.from("time_entries").select("id, store_id, clock_in").eq("user_id", me.id).is("clock_out", null).maybeSingle();
  const mine = data as { id: string; store_id: string; clock_in: string } | null;
  const store = mine ? stores.find((s) => s.id === mine.store_id) : undefined;
  const { data: draft } = store
    ? await supabase.from("closes").select("id").eq("store_id", store.id).eq("status", "draft").limit(1).maybeSingle()
    : { data: null };
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      {mine && store ? (
        <>
          <p className="text-sm text-muted">
            You&apos;re clocked in at {store.name} since {formatTime(mine.clock_in)}.
          </p>
          <form action={startClose}>
            <input type="hidden" name="store_id" value={store.id} />
            <input type="hidden" name="close_id" value={(draft as { id: string } | null)?.id ?? crypto.randomUUID()} />
            <button className="btn-primary w-full">{draft ? "Continue close" : "Close my shift"}</button>
          </form>
          <form action={clockOut}>
            <input type="hidden" name="back" value="/now" />
            <button className="btn-secondary w-full">Clock out</button>
          </form>
        </>
      ) : (
        <details>
          <summary className="btn-ghost -mx-3 inline-flex cursor-pointer items-center">I&apos;m working a shift</summary>
          <div className="mt-3">
            <ClockIn stores={stores.map(({ id, name, number, lat, lng, geofence_m }) => ({ id, name, number, lat, lng, geofence_m }))} homeStoreId={me.home_store_id} />
          </div>
        </details>
      )}
    </section>
  );
}
