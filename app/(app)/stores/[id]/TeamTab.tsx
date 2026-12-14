import Link from "next/link";
import { ChevronRight, Phone } from "lucide-react";
import { listEmployees, listStores, type Store } from "@/lib/data";
import type { Profile } from "@/lib/auth";
import { businessDate, formatDay } from "@/lib/business-date";
import { addDays, weekdayOf } from "@/lib/pay";
import { onLeave, weekMinutes } from "@/lib/schedule";
import { loadSchedule, storesByPerson } from "@/lib/schedule-data";
import { displayPhone } from "@/lib/people";
import { avatarColors, initials } from "@/lib/now";
import { ROLE_LABEL } from "@/lib/roles";
import { shortStoreName } from "@/lib/store-colors";
import { createClient } from "@/lib/supabase/server";
import { SectionHead } from "@/components/stores/StoreBits";

const hours = (m: number) => `${Math.round(m / 6) / 10}h`;

/** Who works this store, and who else has covered it: one tap to call. */
export async function TeamTab({ store, now }: { store: Store; me: Profile; managed: Set<string>; now: Date }) {
  const today = businessDate(now);
  const monday = addDays(today, -weekdayOf(today));
  const since = new Date(now.getTime() - 60 * 86_400_000).toISOString();
  const supabase = await createClient();
  const [employees, allStores, data, worked, openRes] = await Promise.all([
    listEmployees(),
    listStores(),
    loadSchedule(monday, addDays(monday, 6)),
    supabase.from("time_entries").select("user_id").eq("store_id", store.id).gt("clock_in", since).limit(2000),
    supabase.from("time_entries").select("user_id").eq("store_id", store.id).is("clock_out", null),
  ]);
  const active = employees.filter((e) => e.active && e.role !== "owner" && e.role !== "hr");
  const knows = await storesByPerson(active);
  const storeName = new Map(allStores.map((s) => [s.id, shortStoreName(s.name)]));
  const week = weekMinutes(monday, data);
  const shiftsHere = new Set(data.shifts.filter((s) => s.store_id === store.id).map((s) => s.id));
  const plannedHere = new Set(data.assignments.filter((a) => shiftsHere.has(a.shift_id)).map((a) => a.user_id));
  const timesHere = new Map<string, number>();
  for (const r of (worked.data ?? []) as { user_id: string }[]) timesHere.set(r.user_id, (timesHere.get(r.user_id) ?? 0) + 1);
  const onNow = new Set(((openRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id));

  const team = active
    .filter((e) => e.home_store_id === store.id || plannedHere.has(e.id))
    .sort((a, b) => Number(b.home_store_id === store.id) - Number(a.home_store_id === store.id) || a.full_name.localeCompare(b.full_name));
  const teamIds = new Set(team.map((e) => e.id));
  const cover = active
    .filter((e) => !teamIds.has(e.id) && ((timesHere.get(e.id) ?? 0) > 0 || knows.get(e.id)?.has(store.id) || e.home_store_id))
    .sort((a, b) => (timesHere.get(b.id) ?? 0) - (timesHere.get(a.id) ?? 0) || a.full_name.localeCompare(b.full_name))
    .slice(0, 8);

  const row = (e: (typeof active)[number], sub: string, warn?: string) => {
    const c = avatarColors(e.id);
    const phone = displayPhone(e);
    return (
      <li key={e.id} className="flex items-center gap-3 px-4 py-3">
        <Link href={`/settings/employees/${e.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-bold" style={{ background: c.bg, color: c.fg }}>
            {initials(e.full_name)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">
              {e.full_name}
              {onNow.has(e.id) && <span className="pill ml-1.5 bg-[#ecfdf3] px-2 py-0.5 text-[11px] text-ok">here now</span>}
            </span>
            <span className="block truncate text-[13px] text-muted">
              {sub}
              {warn && <span className="text-[#b54708]"> · {warn}</span>}
            </span>
          </span>
        </Link>
        {phone ? (
          <a href={`tel:${phone.e164}`} className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f1f0ec] text-ink" aria-label={`Call ${e.full_name}`}>
            <Phone size={17} aria-hidden />
          </a>
        ) : (
          <ChevronRight size={18} className="text-faint" aria-hidden />
        )}
      </li>
    );
  };

  const leaveNote = (id: string) => {
    const l = onLeave(data.leaves, id, today);
    return l ? `on leave to ${formatDay(l.last_day)}` : undefined;
  };

  return (
    <>
      <section>
        <SectionHead title={`Works here · ${team.length}`} href="/settings/employees/new" link="Add" />
        {team.length ? (
          <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
            {team.map((e) => {
              const parts = [
                e.role === "manager" || e.role === "shift_lead" ? ROLE_LABEL[e.role] : null,
                e.home_store_id && e.home_store_id !== store.id ? `from ${storeName.get(e.home_store_id) ?? "another store"}` : null,
                week.get(e.id) ? `${hours(week.get(e.id)!)} planned this week` : "Not on the schedule this week",
              ].filter(Boolean);
              return row(e, parts.join(" · "), leaveNote(e.id));
            })}
          </ul>
        ) : (
          <p className="card px-4 py-3.5 text-muted">Nobody has this as their home store yet.</p>
        )}
      </section>

      {cover.length > 0 && (
        <section>
          <SectionHead title="Can cover here" />
          <ul className="card divide-y divide-[#f1f0ec] overflow-hidden">
            {cover.map((e) => {
              const n = timesHere.get(e.id) ?? 0;
              const from = e.home_store_id ? `From ${storeName.get(e.home_store_id) ?? "another store"}` : "No home store";
              return row(e, `${from}${n ? ` · worked here ${n} time${n > 1 ? "s" : ""} lately` : ""}`, leaveNote(e.id));
            })}
          </ul>
          <p className="mt-2 px-1 text-[12.5px] text-muted">To borrow someone for a shift, tap Fill on the Week tab. They can clock in here once they&apos;re on it.</p>
        </section>
      )}
    </>
  );
}
