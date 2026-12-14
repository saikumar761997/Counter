import { requireProfile } from "@/lib/auth";
import { isOffice } from "@/lib/roles";
import { listEmployees, listStores } from "@/lib/data";
import { businessDate, formatTime } from "@/lib/business-date";
import { addDays, decimalHours, entryMinutes, periodFor, toCsv } from "@/lib/pay";
import { buildPayRows, getPaySettings, listEntries, listRates } from "@/lib/people";

const dollars = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

export async function GET(request: Request) {
  const me = await requireProfile("manager");
  const url = new URL(request.url);
  const day = url.searchParams.get("day") ?? "";
  const settings = await getPaySettings();
  const now = new Date();
  const period = periodFor(/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : businessDate(now), settings.anchor, settings.kind);
  const last = addDays(period.end, -1);
  const [employees, stores, entries, rates] = await Promise.all([listEmployees(), listStores(), listEntries(period.start, period.end), listRates()]);
  const isOwner = isOffice(me.role);
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const empName = new Map(employees.map((e) => [e.id, e.full_name]));

  let rows: (string | number)[][];
  let name: string;
  if (url.searchParams.get("shifts")) {
    name = `shifts-${period.start}-to-${last}.csv`;
    rows = [["Name", "Store", "Date", "In", "Out", "Hours", "Edited", "Original in", "Original out"]];
    const sorted = [...entries].sort((a, b) => (empName.get(a.user_id) ?? "").localeCompare(empName.get(b.user_id) ?? "") || a.clock_in.localeCompare(b.clock_in));
    for (const e of sorted) {
      rows.push([
        empName.get(e.user_id) ?? "",
        storeName.get(e.store_id) ?? "",
        businessDate(e.clock_in),
        formatTime(e.clock_in),
        e.clock_out ? formatTime(e.clock_out) : "still clocked in",
        decimalHours(entryMinutes(e, now)),
        e.edited_at ? "yes" : "",
        e.orig_clock_in ? formatTime(e.orig_clock_in) : "",
        e.orig_clock_out ? formatTime(e.orig_clock_out) : "",
      ]);
    }
  } else {
    name = `pay-${period.start}-to-${last}.csv`;
    const header = ["Name", "Home store", "Regular hours", "Overtime hours", "Total hours"];
    if (isOwner) header.push("Hourly rate", "Regular pay", "Overtime pay", "Total pay");
    header.push("Shifts", "Edited shifts", "Still clocked in");
    rows = [header];
    for (const r of buildPayRows(employees, entries, rates, period, now)) {
      const row: (string | number)[] = [
        r.emp.full_name,
        storeName.get(r.emp.home_store_id ?? "") ?? "",
        decimalHours(r.totals.regMin),
        decimalHours(r.totals.otMin),
        decimalHours(r.totals.totalMin),
      ];
      if (isOwner) {
        const rate = r.rateCents;
        const reg = rate === null ? null : Math.round((r.totals.regMin * rate) / 60);
        row.push(dollars(rate), dollars(reg), dollars(rate === null || r.payCents === null ? null : r.payCents - reg!), dollars(r.payCents));
      }
      row.push(r.shifts, r.edited, r.open);
      rows.push(row);
    }
  }

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
