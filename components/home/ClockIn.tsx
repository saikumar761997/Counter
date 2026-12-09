"use client";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { suggestStore } from "@/lib/geo";
import { MapPin, Store } from "lucide-react";
import { clockIn } from "@/app/(app)/time/actions";

type S = { id: string; name: string; number: string | null; lat: number | null; lng: number | null; geofence_m: number };
type Geo = "asking" | "found" | "none" | "denied" | "unsupported";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primary min-h-16 w-full text-xl" disabled={pending}>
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

  const status =
    geo === "asking"
      ? "Finding your store…"
      : geo === "found"
        ? "Found by location"
        : geo === "denied" || geo === "unsupported"
          ? "Location is off. Pick your store."
          : anyGps
            ? "Not near a store we know. Pick yours."
            : stores.length > 1
              ? "Pick your store"
              : "Your store";

  return (
    <form action={clockIn} className="card flex flex-col gap-4 p-5">
      <input type="hidden" name="store_id" value={storeId} />
      {!picking && chosen && (
        <div className="flex items-center gap-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-[11px] ${geo === "found" ? "bg-[#ecfdf3] text-[#079455]" : "bg-[#f2f4f7] text-[#475467]"}`}>
            {geo === "found" ? <MapPin size={19} aria-hidden /> : <Store size={19} aria-hidden />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{geo === "found" ? `You're at ${label(chosen)}` : label(chosen)}</span>
            <span className="block text-[13px] text-muted">
              {status}
              {stores.length > 1 && (
                <>
                  {" · "}
                  <button type="button" className="font-semibold text-accent" onClick={() => setPicking(true)}>
                    change
                  </button>
                </>
              )}
            </span>
          </span>
        </div>
      )}
      {picking && (
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Store">
          <p className="text-sm font-medium text-muted">{status}</p>
          {stores.map((s) => (
            <label
              key={s.id}
              className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 font-semibold ${
                s.id === storeId ? "border-ink bg-[#f9fafb]" : "border-line"
              }`}
            >
              <input type="radio" name="pick" checked={s.id === storeId} onChange={() => setStoreId(s.id)} className="size-5 accent-[#0e1116]" />
              {label(s)}
            </label>
          ))}
        </div>
      )}
      <Submit label={picking && chosen && stores.length > 1 ? `Clock in · ${chosen.name}` : "Clock in"} />
    </form>
  );
}
