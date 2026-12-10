// Pure close math. No I/O, no Dates, no floats for money: every amount is integer cents.
// The same functions run in the browser (instant result) and on the server (stored result).
//
// Ticket numbers count DOWN to 1. A bin's number is the NEXT ticket to sell.
//   sold = last − now
// A finished pack sold everything that was left: sold = last.

import { formatCents } from "./money";

// ---------------------------------------------------------------- Inputs

export type PackActivation = {
  /** The pack that was in the bin when the shift started. */
  oldPriceCents: number;
  /** Was the old pack sold out when it was swapped? Only then do its tickets count. */
  oldPackFinished: boolean;
  /** Price and starting number of the new pack. */
  newPriceCents: number;
  newStartTicket: number;
};

export type BinInput = {
  binNo: number;
  /** Price of the pack active at the start of the shift (or the new pack if the bin started empty). */
  priceCents: number;
  /** Next ticket to sell at the start of the shift. null = bin had no active pack. */
  lastTicket: number | null;
  /** Next ticket to sell now. null = "unchanged" (the default). */
  nowTicket: number | null;
  /** "Pack finished" toggle: the pack sold out and no new pack went in. */
  packFinished?: boolean;
  /** A new pack was activated in this bin during the shift. */
  activation?: PackActivation;
  /** Tickets sold in this bin on each of the last (up to 10) submitted closes. */
  history?: number[];
};

export type SafeDrop = { amountCents: number; time: string | null };

export type CartonInput = {
  brand: string;
  /** Count at the end of the previous close. null = first close for this brand. */
  previousCount: number | null;
  remaining: number | null;
  /** Cartons sold per the till, if entered. */
  sold?: number | null;
};

export type CloseInput = {
  toleranceCents: number;
  /** Till report numbers. null = not entered (stores that don't type the till report):
   *  the close then reports what the bins and drawer counted, with no over/short. */
  pos: {
    scratchSalesCents: number;
    onlineSalesCents: number;
    payoutsCents: number;
    cashSalesCents: number;
    beginningTillCents: number;
  } | null;
  /** From the lottery terminal report. null = not entered. */
  terminal?: { onlineSalesCents: number | null; payoutsCents: number | null };
  bins: BinInput[];
  safeDrops: SafeDrop[];
  countedDrawerCents: number;
  cartons: CartonInput[];
};

// ---------------------------------------------------------------- Outputs

export type FlagKind =
  | "bin_went_up"
  | "bin_unusual"
  | "bin_bad_number"
  | "lottery_gap"
  | "cash_gap"
  | "safe_drop_invalid"
  | "online_mismatch"
  | "payouts_mismatch"
  | "carton_gap";

export type Flag = {
  kind: FlagKind;
  /** Short, plain reason a cashier understands. Points at bins and counts, never at people. */
  message: string;
  binNo?: number;
  /** Warnings don't change the headline; only lottery and cash gaps make a store red. */
  severity: "alert" | "warning";
};

export type BinResult = {
  binNo: number;
  skipped: boolean;
  sold: number;
  amountCents: number;
  flags: Flag[];
};

export type CheckStatus = "ok" | "flag" | "info";
export type Check = { key: string; label: string; status: CheckStatus; detail: string };

export type CloseResult = {
  bins: BinResult[];
  countedScratchCents: number;
  /** POS scratch − counted scratch. Negative = short (tickets left the bins unrung). */
  lotteryOverShortCents: number;
  expectedDrawerCents: number;
  /** Counted − expected. Negative = short. */
  cashOverShortCents: number;
  safeDropsTotalCents: number;
  checks: Check[];
  flags: Flag[];
  balanced: boolean;
  headline: string;
  recheckBins: number[];
  /** False when there was no till report to compare against. */
  hasPos: boolean;
};

// ---------------------------------------------------------------- Bins

const UNUSUAL_MULTIPLIER = 3;
const UNUSUAL_MIN_HISTORY = 3;
const UNUSUAL_MIN_SOLD = 3; // a bin that usually sells 0 isn't "unusual" for selling 1 or 2

function assertCents(n: number, what: string) {
  if (!Number.isSafeInteger(n)) throw new Error(`${what} must be integer cents, got ${n}`);
}

function isTicket(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

export function computeBin(bin: BinInput): BinResult {
  assertCents(bin.priceCents, `Bin ${bin.binNo} price`);
  const flags: Flag[] = [];
  const result = (sold: number, amountCents: number, skipped = false): BinResult => ({
    binNo: bin.binNo,
    skipped,
    sold,
    amountCents,
    flags,
  });

  // New pack during the shift: the activation record explains the jump, so no "went up" flag.
  if (bin.activation) {
    const a = bin.activation;
    assertCents(a.oldPriceCents, `Bin ${bin.binNo} old price`);
    assertCents(a.newPriceCents, `Bin ${bin.binNo} new price`);
    // Tickets are numbered down to 000, so a sold-out pack sold its last count plus ticket 000.
    const oldSold = a.oldPackFinished && isTicket(bin.lastTicket) ? bin.lastTicket + 1 : 0;
    const now = bin.nowTicket ?? a.newStartTicket; // unchanged = nothing sold from the new pack yet
    let newSold = 0;
    if (!isTicket(now)) {
      flags.push(badNumber(bin.binNo));
    } else if (now > a.newStartTicket) {
      flags.push({
        kind: "bin_went_up",
        severity: "alert",
        binNo: bin.binNo,
        message: `Bin ${bin.binNo}: number is above the new pack's start (${a.newStartTicket} → ${now}). Recount.`,
      });
    } else {
      newSold = a.newStartTicket - now;
    }
    const sold = oldSold + newSold;
    pushUnusual(bin, sold, flags);
    return result(sold, oldSold * a.oldPriceCents + newSold * a.newPriceCents);
  }

  // Bin with no active pack: skipped in the math.
  if (bin.lastTicket === null) return result(0, 0, true);

  if (!isTicket(bin.lastTicket)) {
    flags.push(badNumber(bin.binNo));
    return result(0, 0);
  }

  if (bin.packFinished) {
    // Sold out: every ticket from the last count down to 000.
    const sold = bin.lastTicket + 1;
    pushUnusual(bin, sold, flags);
    return result(sold, sold * bin.priceCents);
  }

  const now = bin.nowTicket ?? bin.lastTicket;
  if (!isTicket(now)) {
    flags.push(badNumber(bin.binNo));
    return result(0, 0);
  }
  if (now > bin.lastTicket) {
    flags.push({
      kind: "bin_went_up",
      severity: "alert",
      binNo: bin.binNo,
      message: `Bin ${bin.binNo}: number went up (${bin.lastTicket} → ${now}). Recount or activate new pack.`,
    });
    return result(0, 0); // never negative
  }

  const sold = bin.lastTicket - now;
  pushUnusual(bin, sold, flags);
  return result(sold, sold * bin.priceCents);
}

function badNumber(binNo: number): Flag {
  return {
    kind: "bin_bad_number",
    severity: "alert",
    binNo,
    message: `Bin ${binNo}: that ticket number doesn't look right. Recount.`,
  };
}

/** Average tickets per shift over the last 10 closes; null if fewer than 3 closes of history. */
export function binAverage(history: number[] | undefined): number | null {
  const recent = (history ?? []).slice(-10);
  if (recent.length < UNUSUAL_MIN_HISTORY) return null;
  return recent.reduce((s, n) => s + n, 0) / recent.length;
}

function pushUnusual(bin: BinInput, sold: number, flags: Flag[]) {
  const avg = binAverage(bin.history);
  if (avg === null || sold < UNUSUAL_MIN_SOLD) return;
  if (sold > UNUSUAL_MULTIPLIER * avg) {
    flags.push({
      kind: "bin_unusual",
      severity: "warning",
      binNo: bin.binNo,
      message: `Bin ${bin.binNo}: ${sold} tickets sold, more than 3× its usual (about ${Math.round(avg * 10) / 10}). Recount to be sure.`,
    });
  }
}

// ---------------------------------------------------------------- Whole close

function moneyWord(cents: number): string {
  return formatCents(Math.abs(cents));
}

function listBins(nos: number[]): string {
  if (nos.length <= 1) return nos.join("");
  return `${nos.slice(0, -1).join(", ")} and ${nos[nos.length - 1]}`;
}

export function computeClose(input: CloseInput): CloseResult {
  const tol = input.toleranceCents;
  assertCents(tol, "Tolerance");
  if (input.pos) for (const [k, v] of Object.entries(input.pos)) assertCents(v, `POS ${k}`);
  assertCents(input.countedDrawerCents, "Counted drawer");

  const flags: Flag[] = [];
  const checks: Check[] = [];

  // Lottery ------------------------------------------------------------------
  const bins = [...input.bins].sort((a, b) => a.binNo - b.binNo).map(computeBin);
  for (const b of bins) flags.push(...b.flags);
  const countedScratchCents = bins.reduce((s, b) => s + b.amountCents, 0);
  const pos = input.pos;
  const lotteryOverShortCents = pos ? pos.scratchSalesCents - countedScratchCents : 0;
  const lotteryOk = Math.abs(lotteryOverShortCents) <= tol;

  const flaggedBins = [...new Set(bins.filter((b) => b.flags.length > 0).map((b) => b.binNo))];
  let recheckBins: number[] = [];
  if (!lotteryOk) {
    recheckBins = flaggedBins.length
      ? flaggedBins
      : bins
          .filter((b) => b.amountCents > 0)
          .sort((a, b) => b.amountCents - a.amountCents || a.binNo - b.binNo)
          .slice(0, 2)
          .map((b) => b.binNo)
          .sort((a, b) => a - b);
    const dir = lotteryOverShortCents < 0 ? "short" : "over";
    flags.push({
      kind: "lottery_gap",
      severity: "alert",
      message:
        `Lottery ${dir} ${moneyWord(lotteryOverShortCents)}: bins count ${formatCents(countedScratchCents)}, ` +
        `till rang ${formatCents(pos?.scratchSalesCents ?? 0)}.` +
        (recheckBins.length ? ` Recheck bin${recheckBins.length > 1 ? "s" : ""} ${listBins(recheckBins)}.` : ""),
    });
  }
  const ticketsSold = bins.reduce((n, b) => n + b.sold, 0);
  checks.push({
    key: "scratch",
    label: "Scratch tickets",
    status: !pos ? (flaggedBins.length ? "flag" : "ok") : lotteryOk ? "ok" : "flag",
    detail: !pos
      ? `${ticketsSold} sold · ${formatCents(countedScratchCents)}${flaggedBins.length ? ` · check bin${flaggedBins.length > 1 ? "s" : ""} ${listBins(flaggedBins)}` : ""}`
      : lotteryOk
        ? `Bins ${formatCents(countedScratchCents)} match the till`
        : `${lotteryOverShortCents < 0 ? "Short" : "Over"} ${moneyWord(lotteryOverShortCents)}`,
  });

  // Cash ---------------------------------------------------------------------
  const safeDropsTotalCents = input.safeDrops.reduce((s, d) => {
    assertCents(d.amountCents, "Safe drop");
    return s + d.amountCents;
  }, 0);
  const expectedDrawerCents = pos ? pos.beginningTillCents + pos.cashSalesCents - safeDropsTotalCents : input.countedDrawerCents;
  const cashOverShortCents = pos ? input.countedDrawerCents - expectedDrawerCents : 0;
  const cashOk = Math.abs(cashOverShortCents) <= tol;
  if (!cashOk) {
    flags.push({
      kind: "cash_gap",
      severity: "alert",
      message: `Cash ${cashOverShortCents < 0 ? "short" : "over"} ${moneyWord(cashOverShortCents)}: drawer ${formatCents(input.countedDrawerCents)}, expected ${formatCents(expectedDrawerCents)}. Recount the drawer and check safe drops.`,
    });
  }
  checks.push({
    key: "cash",
    label: "Cash in drawer",
    status: !pos ? "info" : cashOk ? "ok" : "flag",
    detail: !pos
      ? `${formatCents(input.countedDrawerCents)} counted`
      : cashOk
      ? `${formatCents(input.countedDrawerCents)} (expected ${formatCents(expectedDrawerCents)})`
      : `${cashOverShortCents < 0 ? "Short" : "Over"} ${moneyWord(cashOverShortCents)}`,
  });

  // Safe drops ---------------------------------------------------------------
  const badDrops = input.safeDrops.filter((d) => d.amountCents <= 0 || !d.time);
  if (badDrops.length) {
    flags.push({
      kind: "safe_drop_invalid",
      severity: "warning",
      message: `${badDrops.length} safe drop${badDrops.length > 1 ? "s are" : " is"} missing a time or amount.`,
    });
  }
  checks.push({
    key: "safe_drops",
    label: "Safe drops",
    status: badDrops.length ? "flag" : "ok",
    detail: `${input.safeDrops.length} drop${input.safeDrops.length === 1 ? "" : "s"}, ${formatCents(safeDropsTotalCents)}`,
  });

  // Online lotto + payouts: POS vs lottery terminal ----------------------------
  const compare = (
    key: "online" | "payouts",
    label: string,
    posCents: number,
    termCents: number | null | undefined,
    kind: FlagKind,
  ) => {
    if (termCents === null || termCents === undefined) {
      checks.push({ key, label, status: "info", detail: `${formatCents(posCents)} (terminal not entered)` });
      return;
    }
    assertCents(termCents, label);
    const diff = posCents - termCents;
    if (diff !== 0) {
      flags.push({
        kind,
        severity: "warning",
        message: `${label}: till ${formatCents(posCents)} vs terminal ${formatCents(termCents)} (${diff < 0 ? "-" : "+"}${moneyWord(diff)}).`,
      });
    }
    checks.push({
      key,
      label,
      status: diff === 0 ? "ok" : "flag",
      detail: diff === 0 ? `${formatCents(posCents)} matches terminal` : `Off by ${moneyWord(diff)}`,
    });
  };
  if (pos) {
    compare("online", "Online lotto", pos.onlineSalesCents, input.terminal?.onlineSalesCents, "online_mismatch");
    compare("payouts", "Lottery payouts", pos.payoutsCents, input.terminal?.payoutsCents, "payouts_mismatch");
  }

  // Cartons ------------------------------------------------------------------
  const cartonFlags: string[] = [];
  for (const c of input.cartons) {
    if (c.previousCount === null || c.remaining === null || c.sold === null || c.sold === undefined) continue;
    const dropped = c.previousCount - c.remaining;
    if (dropped > c.sold) {
      const missing = dropped - c.sold;
      cartonFlags.push(c.brand);
      flags.push({
        kind: "carton_gap",
        severity: "warning",
        message: `${c.brand}: count dropped by ${dropped} but ${c.sold} rang up (${missing} unaccounted). Recount.`,
      });
    }
  }
  const uncounted = input.cartons.filter((c) => c.remaining === null).map((c) => c.brand);
  checks.push({
    key: "cartons",
    label: "Cartons",
    status: cartonFlags.length || uncounted.length ? "flag" : input.cartons.length ? "ok" : "info",
    detail: uncounted.length
      ? `Not counted: ${uncounted.join(", ")}`
      : cartonFlags.length
        ? `Check ${cartonFlags.join(", ")}`
        : input.cartons.map((c) => `${c.brand} ${c.remaining}`).join(", ") || "None tracked",
  });

  // Headline -----------------------------------------------------------------
  const balanced = lotteryOk && cashOk;
  let headline = pos ? "Balanced ✓" : `Scratch sold ${formatCents(countedScratchCents)}`;
  if (!balanced) {
    const parts: string[] = [];
    if (!lotteryOk) {
      parts.push(
        `Lottery ${lotteryOverShortCents < 0 ? "short" : "over"} ${moneyWord(lotteryOverShortCents)}` +
          (recheckBins.length ? ` — check bin${recheckBins.length > 1 ? "s" : ""} ${listBins(recheckBins)}` : ""),
      );
    }
    if (!cashOk) parts.push(`Cash ${cashOverShortCents < 0 ? "short" : "over"} ${moneyWord(cashOverShortCents)}`);
    headline = parts.join(" · ");
  }

  return {
    bins,
    countedScratchCents,
    lotteryOverShortCents,
    expectedDrawerCents,
    cashOverShortCents,
    safeDropsTotalCents,
    checks,
    flags,
    balanced,
    headline,
    recheckBins,
    hasPos: pos !== null,
  };
}
