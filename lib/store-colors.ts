// One color per store, stable by store number then name, so the shifts board reads at a glance.
export type StoreColor = { dot: string; bg: string; fg: string };

const PALETTE: StoreColor[] = [
  { dot: "#4f46e5", bg: "#eef0ff", fg: "#3538cd" }, // indigo
  { dot: "#0e9384", bg: "#e6f6f4", fg: "#0b7a6f" }, // teal
  { dot: "#dd2590", bg: "#fdecf5", fg: "#b0156a" }, // pink
  { dot: "#ef6820", bg: "#fff3e6", fg: "#c25200" }, // orange
  { dot: "#7a5af8", bg: "#f4f0ff", fg: "#5925dc" }, // violet
  { dot: "#2e90fa", bg: "#eaf4ff", fg: "#175cd3" }, // blue
  { dot: "#66c61c", bg: "#f0fbe6", fg: "#3b7c0f" }, // green
  { dot: "#e31b54", bg: "#fff0f3", fg: "#c01048" }, // rose
];

type S = { id: string; number: string | null; name: string };

function order(a: S, b: S): number {
  const na = Number(a.number);
  const nb = Number(b.number);
  if (Number.isFinite(na) && Number.isFinite(nb) && a.number && b.number && na !== nb) return na - nb;
  return a.name.localeCompare(b.name);
}

export function storeColors(stores: S[]): Map<string, StoreColor> {
  return new Map([...stores].sort(order).map((s, i) => [s.id, PALETTE[i % PALETTE.length]]));
}

/** "Heavens gas mamoth" -> "Mamoth", "Derry" -> "Derry": the word people use for the store. */
export function shortStoreName(name: string): string {
  const words = name.trim().split(/\s+/);
  const w = words[words.length - 1] ?? name;
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function sortStores<T extends S>(stores: T[]): T[] {
  return [...stores].sort(order);
}
