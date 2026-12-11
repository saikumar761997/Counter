/**
 * Is a ticket number typed on the keypad complete, so the keypad can move to the next bin?
 * Complete = all three printed digits ("007"), or as many digits as the last count without a
 * leading zero. A leading zero means more digits are coming, so "0" alone never jumps.
 */
export function ticketTypedComplete(raw: string, base: number | null): boolean {
  if (base === null || raw === "") return false;
  if (raw.length >= 3) return true;
  const val = raw.replace(/^0+(?=\d)/, "");
  return !raw.startsWith("0") && val.length >= String(base).length;
}
