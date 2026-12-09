"use client";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { suggestStore } from "@/lib/geo";
import { clockIn } from "@/app/(app)/time/actions";

type S = { id: string; name: string; number: string | null; lat: number | null; lng: number | null; geofence_m: number };
type Geo = "asking" | "found" | "none" | "denied" | "unsupported";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary w-full text-xl" disabled={pending}>
      {pending ? "Clocking in…" : label}
    </button>
  );
}

/** Suggest the store you're standing in; you confirm. If location is off, you pick. */
export function ClockIn({ stores, homeStoreId }: { stores: S[]; homeStoreId: string | null }) {
  const anyGps = stores.some((s) => s.lat != null && s.lng != null);
  const [geo, setGeo] = useState<Geo>(anyGps ? "asking" : "none");
  const fallback = stores.find((s) => s.id === homeStoreId)?.id ?? stores[0]?.id ?? "";
  const [storeId, setStoreId] = useState(fallback);
  const [picking, setPicking] = useState(stores.length > 1 && !anyGps);

  useEffect(() => {
    if (geo !== "asking") return;
    if (!navigator.geolocation) {
      Promise.resolve().then(() => {
        setGeo("unsupported");
        setPicking(stores.length > 1);
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const hit = suggestStore(stores, { lat: pos.coords.latitude, lng: pos.coords.longitude }, pos.coords.accuracy);
        if (hit) {
          setStoreId(hit.store.id);
          setGeo("found");
        } else {
          setGeo("none");
          setPicking(stores.length > 1);
        }
      },
      () => {
        setGeo("denied");
        setPicking(stores.length > 1);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, [geo, stores]);

  if (stores.length === 0) return <p className="text-muted">No stores yet. Ask your manager.</p>;
  const chosen = stores.find((s) => s.id === storeId);
  const label = (s: S) => `${s.number ? `#${s.number} ` : ""}${s.name}`;

  return (
    <form action={clockIn} className="flex flex-col gap-3">
      <input type="hidden" name="store_id" value={storeId} />
      {geo === "asking" && <p className="text-sm text-muted">Finding your store…</p>}
      {geo === "found" && chosen && <p className="text-sm text-ok">You&apos;re at {label(chosen)}.</p>}
      {(geo === "denied" || geo === "unsupported") && <p className="text-sm text-muted">Location is off. Pick your store.</p>}
      {geo === "none" && anyGps && <p className="text-sm text-muted">Not near a store we know. Pick yours.</p>}

      {picking ? (
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Store">
          {stores.map((s) => (
            <label
              key={s.id}
              className={`flex min-h-12 items-center gap-3 rounded-2xl border bg-white px-4 font-semibold ${
                s.id === storeId ? "border-accent" : "border-line"
              }`}
            >
              <input type="radio" name="pick" checked={s.id === storeId} onChange={() => setStoreId(s.id)} className="size-5" />
              {label(s)}
            </label>
          ))}
        </div>
      ) : (
        stores.length > 1 && (
          <button type="button" className="btn-ghost self-start" onClick={() => setPicking(true)}>
            Not {chosen?.name}? Pick another store
          </button>
        )
      )}
      <Submit label={chosen && stores.length > 1 ? `Clock in · ${chosen.name}` : "Clock in"} />
    </form>
  );
}
