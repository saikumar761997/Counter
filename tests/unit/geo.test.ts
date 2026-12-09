import { describe, expect, it } from "vitest";
import { distanceMeters, suggestStore } from "@/lib/geo";

const derry = { id: "derry", lat: 42.8806, lng: -71.3273, geofence_m: 200 };
const dunbarton = { id: "dunbarton", lat: 43.1026, lng: -71.6165, geofence_m: 200 };
const noGps = { id: "x", lat: null, lng: null, geofence_m: 200 };

describe("geo", () => {
  it("measures distance", () => {
    expect(distanceMeters(derry, derry)).toBe(0);
    const km = distanceMeters(derry, dunbarton) / 1000;
    expect(km).toBeGreaterThan(32);
    expect(km).toBeLessThan(35);
  });

  it("suggests the store you're standing in", () => {
    const near = { lat: 42.8812, lng: -71.3273 }; // ~67 m north
    expect(suggestStore([dunbarton, derry, noGps], near)?.store.id).toBe("derry");
  });

  it("suggests nothing when you're far away or stores have no location", () => {
    expect(suggestStore([derry, dunbarton], { lat: 42.95, lng: -71.45 })).toBeNull();
    expect(suggestStore([noGps], { lat: 0, lng: 0 })).toBeNull();
  });

  it("allows for GPS accuracy, capped at 150 m", () => {
    const at = { lat: 42.8806 + 0.0027, lng: -71.3273 }; // ~300 m away
    expect(suggestStore([derry], at, 50)).toBeNull();
    expect(suggestStore([derry], at, 120)?.store.id).toBe("derry");
    expect(suggestStore([derry], { lat: 42.8806 + 0.0045, lng: -71.3273 }, 5000)).toBeNull(); // 500 m
  });
});
