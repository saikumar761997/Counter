// Which required parts of a close are still empty. Until this list is empty the result
// screen shows "Not finished" and Submit is disabled (and the server refuses to submit).

export type MissingPart = { step: "pos" | "cash" | "cartons"; label: string };

type CloseFields = {
  pos_scratch_cents: number | null;
  pos_online_cents: number | null;
  pos_payouts_cents: number | null;
  pos_cash_sales_cents: number | null;
  begin_till_cents: number | null;
  counted_drawer_cents: number | null;
};

export function missingParts(close: CloseFields, cartons: { remaining: number | null }[]): MissingPart[] {
  const out: MissingPart[] = [];
  const till = [
    close.pos_scratch_cents,
    close.pos_online_cents,
    close.pos_payouts_cents,
    close.pos_cash_sales_cents,
    close.begin_till_cents,
  ];
  if (till.some((v) => v === null || v === undefined)) out.push({ step: "pos", label: "till report" });
  if (close.counted_drawer_cents === null || close.counted_drawer_cents === undefined)
    out.push({ step: "cash", label: "drawer count" });
  if (cartons.some((c) => c.remaining === null || c.remaining === undefined)) out.push({ step: "cartons", label: "cartons" });
  return out;
}
