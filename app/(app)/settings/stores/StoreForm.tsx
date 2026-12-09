"use client";
import { useState } from "react";
import type { Store } from "@/lib/data";
import { CHANGE_SAFE, DEFAULT_UNITS } from "@/lib/change-safe";
import { saveStore } from "../actions";

export function StoreForm({ store }: { store?: Store }) {
  const [lat, setLat] = useState(store?.lat?.toString() ?? "");
  const [lng, setLng] = useState(store?.lng?.toString() ?? "");
  const [locMsg, setLocMsg] = useState<string | null>(null);

  function useMyLocation() {
    if (!navigator.geolocation) return setLocMsg("This phone can't share location.");
    setLocMsg("Getting location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(6));
        setLng(p.coords.longitude.toFixed(6));
        setLocMsg(`Got it (accurate to about ${Math.round(p.coords.accuracy)} m). Tap Save.`);
      },
      () => setLocMsg("Location was blocked. Allow it in your browser settings, or type it in."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const tol = ((store?.tolerance_cents ?? 1000) / 100).toFixed(2);

  return (
    <form action={saveStore} className="flex flex-col gap-4">
      {store && <input type="hidden" name="id" value={store.id} />}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Store name</span>
        <input name="name" required defaultValue={store?.name} className="field" placeholder="Derry" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Store number</span>
        <input name="number" defaultValue={store?.number ?? ""} className="field" inputMode="numeric" placeholder="43" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Address</span>
        <input name="address" defaultValue={store?.address ?? ""} className="field" />
      </label>

      <fieldset className="flex flex-col gap-2 rounded-xl border-2 border-line p-4">
        <legend className="px-1 text-sm font-medium">Location (for clock-in)</legend>
        <button type="button" onClick={useMyLocation} className="btn-secondary">
          Use my current location
        </button>
        {locMsg && <p className="text-sm text-muted">{locMsg}</p>}
        <div className="grid grid-cols-2 gap-2">
          <input name="lat" value={lat} onChange={(e) => setLat(e.target.value)} className="field text-base" inputMode="decimal" placeholder="Latitude" />
          <input name="lng" value={lng} onChange={(e) => setLng(e.target.value)} className="field text-base" inputMode="decimal" placeholder="Longitude" />
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm">Geofence radius (meters)</span>
          <input name="geofence_m" defaultValue={store?.geofence_m ?? 200} className="field" inputMode="numeric" />
        </label>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Over/short tolerance ($)</span>
        <input name="tolerance" defaultValue={tol} className="field" inputMode="decimal" />
      </label>
      <fieldset className="flex flex-col gap-2 rounded-xl border-2 border-line p-4">
        <legend className="px-1 text-sm font-medium">Change safe: dollars in one roll or bundle</legend>
        <div className="grid grid-cols-2 gap-2">
          {CHANGE_SAFE.map((d) => (
            <label key={d.key} className="flex flex-col gap-1">
              <span className="text-xs text-muted">{d.label.replace(/s$/, "")}</span>
              <input
                name={`unit_${d.key}`}
                defaultValue={((store?.change_safe_units?.[d.key] ?? DEFAULT_UNITS[d.key]) / 100).toFixed(2)}
                inputMode="decimal"
                className="field text-base"
              />
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn-primary">Save store</button>
    </form>
  );
}
