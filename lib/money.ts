// All money is integer cents. These are the only conversions between text and cents.

/** "324.43" | "$1,024.5" | "17" -> cents. Returns null for anything else. */
export function parseDollars(input: string): number | null {
  const v = input.trim().replace(/[$,\s]/g, "");
  const m = /^(-)?(\d+)(?:\.(\d{0,2}))?$/.exec(v);
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents)) return null;
  return m[1] ? -cents : cents;
}

/** 32443 -> "$324.43", -3000 -> "-$30.00" */
export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(`Not integer cents: ${cents}`);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}
