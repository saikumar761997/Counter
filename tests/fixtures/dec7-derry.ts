// Real numbers from the Dec 7 2026 close at Store #43 Derry (from the paper sheet),
// plus the filler bins the spec asks for: 12 bins selling $47 combined, 19 unchanged.
import type { BinInput, CloseInput } from "@/lib/close-math";

const $ = (dollars: number) => Math.round(dollars * 100);

/** Derry bin prices: $30x1, $25x2, $20x4, $10x9, $5x9, $3x3, $2x7, $1x5 (40 bins). */
export function derryPrice(binNo: number): number {
  if (binNo === 1) return 30;
  if (binNo <= 3) return 25;
  if (binNo <= 7) return 20;
  if (binNo <= 16) return 10;
  if (binNo <= 25) return 5;
  if (binNo <= 28) return 3;
  if (binNo <= 35) return 2;
  return 1;
}

/** [last, now] for bins that changed. Everything else stays at "unchanged". */
const sheet: Record<number, [number, number]> = {
  // From the paper sheet ($201 total, bin 8 went up)
  1: [28, 27], // $30 x1
  5: [28, 27], // $20 x1
  8: [42, 43], // $10 went UP
  9: [48, 44], // $10 x4
  11: [15, 12], // $10 x3
  24: [56, 52], // $5 x4
  25: [57, 50], // $5 x7
  26: [84, 78], // $3 x6
  33: [107, 103], // $2 x4
  // Filler: 12 bins, $47 combined
  10: [40, 39], // $10
  12: [33, 32], // $10
  17: [60, 59], // $5
  18: [71, 70], // $5
  27: [55, 54], // $3
  28: [62, 61], // $3
  29: [120, 119], // $2
  30: [98, 97], // $2
  31: [77, 75], // $2 x2
  36: [250, 249], // $1
  37: [180, 179], // $1
  38: [210, 209], // $1
};

/** Normal history: ~3 tickets a shift. Bin 25 usually sells ~2, so 7 is unusual. */
function historyFor(binNo: number): number[] {
  if (binNo === 25) return [2, 1, 3, 2, 2, 1, 2, 3, 2, 2];
  return [3, 2, 4, 3, 3, 2, 3, 4, 3, 3];
}

export function dec7Bins(): BinInput[] {
  const bins: BinInput[] = [];
  for (let n = 1; n <= 40; n++) {
    const row = sheet[n];
    bins.push({
      binNo: n,
      priceCents: $(derryPrice(n)),
      lastTicket: row ? row[0] : 40, // unchanged bins: any number, now = null
      nowTicket: row ? row[1] : null,
      history: historyFor(n),
    });
  }
  return bins;
}

export const dec7Input: CloseInput = {
  toleranceCents: $(10),
  pos: {
    scratchSalesCents: $(218), // 39 tickets
    onlineSalesCents: $(102),
    payoutsCents: $(30), // 2 scratch payouts
    cashSalesCents: 67478,
    beginningTillCents: 16665,
  },
  terminal: { onlineSalesCents: $(102), payoutsCents: $(30) },
  bins: dec7Bins(),
  safeDrops: [{ amountCents: $(517), time: "22:46" }],
  countedDrawerCents: 32443,
  cartons: [
    { brand: "Marlboro", previousCount: 1, remaining: 1, sold: 0 },
    { brand: "Camel", previousCount: 1, remaining: 1, sold: 0 },
  ],
};
