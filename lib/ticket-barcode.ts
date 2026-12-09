/**
 * NH scratch tickets carry an Interleaved 2 of 5 barcode on the back, e.g.
 * 169204927102718075405636 = game 1692, pack 049271, ticket 027, then validation digits.
 * The printed line under it reads "1692-049271-027".
 */
export type TicketCode = { game: string; pack: string; ticket: number };

export function parseTicketBarcode(raw: string): TicketCode | null {
  const digits = raw.replace(/\D/g, "");
  // Game (4) + pack (6) + ticket (3) + validation; real codes are 20+ digits.
  const m = /^(\d{4})(\d{6})(\d{3})\d{7,}$/.exec(digits);
  if (!m) return null;
  return { game: m[1], pack: m[2], ticket: Number(m[3]) };
}
