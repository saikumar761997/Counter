export type LatLng = { lat: number; lng: number };

/** Great-circle distance in meters. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

type GeoStore = { id: string; lat: number | null; lng: number | null; geofence_m: number };

/**
 * The closest store whose geofence contains you. Phone accuracy is generous indoors, so a fix
 * counts if the circle of uncertainty (capped at 150 m) touches the fence. Returns null when
 * no store is near enough; the person then picks by hand.
 */
export function suggestStore<T extends GeoStore>(stores: T[], at: LatLng, accuracyM = 0): { store: T; meters: number } | null {
  const slack = Math.min(Math.max(accuracyM, 0), 150);
  let best: { store: T; meters: number } | null = null;
  for (const s of stores) {
    if (s.lat == null || s.lng == null) continue;
    const meters = distanceMeters(at, { lat: s.lat, lng: s.lng });
    if (meters > s.geofence_m + slack) continue;
    if (!best || meters < best.meters) best = { store: s, meters };
  }
  return best;
}
