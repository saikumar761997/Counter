// Change safe is counted in rolls (coins) and bundles (bills), like the paper sheet.
export const CHANGE_SAFE = [
  { key: "1c", label: "1¢ rolls" },
  { key: "5c", label: "5¢ rolls" },
  { key: "10c", label: "10¢ rolls" },
  { key: "25c", label: "25¢ rolls" },
  { key: "1", label: "$1 bundles" },
  { key: "5", label: "$5 bundles" },
  { key: "10", label: "$10 bundles" },
] as const;

/** Cents per roll/bundle. Standard bank rolls; bill bundles of 25. Each store can change these. */
export const DEFAULT_UNITS: Record<string, number> = {
  "1c": 50,
  "5c": 200,
  "10c": 500,
  "25c": 1000,
  "1": 2500,
  "5": 12500,
  "10": 25000,
};

export function changeSafeValue(counts: Record<string, number>, units: Record<string, number> = DEFAULT_UNITS): number {
  return CHANGE_SAFE.reduce((sum, d) => sum + (counts[d.key] ?? 0) * (units[d.key] ?? DEFAULT_UNITS[d.key]), 0);
}
