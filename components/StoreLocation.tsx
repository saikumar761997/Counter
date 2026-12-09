"use client";
import { useRef, useState } from "react";
import { setStoreLocation } from "@/app/(app)/settings/actions";

/** Owner/manager stands in the store and taps once. Saves straight away. */
export function StoreLocation({
  storeId,
  hasLocation,
  radius,
  back,
}: {
  storeId: string;
  hasLocation: boolean;
  radius: number;
  back: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  function locate() {
    if (!navigator.geolocation) return setMsg("This phone can't share location.");
    setMsg("Getting location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(6));
        setLng(p.coords.longitude.toFixed(6));
        setMsg(`Got it (about ${Math.round(p.coords.accuracy)} m). Saving…`);
        setTimeout(() => form.current?.requestSubmit(), 0);
      },
      () => setMsg("Location is blocked. Allow it for this site in your browser settings and try again."),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <form ref={form} action={setStoreLocation} className="flex flex-col gap-2 rounded-xl border-2 border-line p-4">
      <input type="hidden" name="id" value={storeId} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="lat" value={lat} />
      <input type="hidden" name="lng" value={lng} />
      <p className="font-semibold">Clock-in location</p>
      <p className="text-sm text-muted">
        {hasLocation
          ? `Set. Phones within ${radius} m get this store suggested at clock-in.`
          : "Not set, so clock-in can't suggest this store. Stand inside the store and tap below."}
      </p>
      <button type="button" onClick={locate} className={hasLocation ? "btn-secondary" : "btn-primary"}>
        Use my current location
      </button>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>Radius</span>
        <select
          name="geofence_m"
          defaultValue={String(radius)}
          className="field text-base"
          onChange={() => hasLocation && form.current?.requestSubmit()}
        >
          {[100, 150, 200, 300, 500].map((m) => (
            <option key={m} value={m}>
              {m} m{m === 200 ? " (default)" : ""}
            </option>
          ))}
        </select>
      </label>
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </form>
  );
}
