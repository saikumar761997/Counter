import "server-only";
import { createClient } from "./supabase/server";
import type { Role } from "./roles";

export type Store = {
  id: string;
  number: string | null;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  geofence_m: number;
  tolerance_cents: number;
  change_safe_units: Record<string, number>;
  /** "06:00:00" local; null = open 24 hours or not set. */
  opens_at: string | null;
  /** Minutes after opening to tell the owner nobody clocked in; null = off. */
  open_alert_minutes: number | null;
  active: boolean;
};

export type Employee = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  /** Number to call/text, if different from the sign-in phone. */
  contact_phone: string | null;
  role: Role;
  active: boolean;
  home_store_id: string | null;
};

export type Access = { user_id: string; store_id: string; kind: "allowed" | "manages" };

export type CoverGrant = {
  id: string;
  user_id: string;
  store_id: string;
  created_at: string;
  expires_at: string;
  ended_at: string | null;
};

const STORE_COLS = "id, number, name, address, lat, lng, geofence_m, tolerance_cents, change_safe_units, opens_at, open_alert_minutes, active";
const EMP_COLS = "id, full_name, email, phone, contact_phone, role, active, home_store_id";

/** Stores the caller can see (RLS decides). */
export async function listStores(): Promise<Store[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("stores").select(STORE_COLS).order("name");
  if (error) throw error;
  return (data ?? []) as Store[];
}

export async function getStore(id: string): Promise<Store | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("stores").select(STORE_COLS).eq("id", id).maybeSingle();
  return (data as Store) ?? null;
}

/** Stores the caller manages: all for owner, "manages" rows for a manager. */
export async function listManagedStoreIds(meId: string, role: Role): Promise<Set<string>> {
  const supabase = await createClient();
  if (role === "owner" || role === "hr") {
    const { data } = await supabase.from("stores").select("id");
    return new Set((data ?? []).map((s) => s.id as string));
  }
  const { data } = await supabase
    .from("store_access")
    .select("store_id")
    .eq("user_id", meId)
    .eq("kind", "manages");
  return new Set((data ?? []).map((r) => r.store_id as string));
}

export async function listEmployees(): Promise<Employee[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select(EMP_COLS).order("full_name");
  if (error) throw error;
  return (data ?? []) as Employee[];
}

export async function getEmployee(id: string): Promise<Employee | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select(EMP_COLS).eq("id", id).maybeSingle();
  return (data as Employee) ?? null;
}

export async function listAccess(userId: string): Promise<Access[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("store_access")
    .select("user_id, store_id, kind")
    .eq("user_id", userId);
  return (data ?? []) as Access[];
}

export async function listActiveCovers(userId: string): Promise<CoverGrant[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cover_grants")
    .select("id, user_id, store_id, created_at, expires_at, ended_at")
    .eq("user_id", userId)
    .is("ended_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  return (data ?? []) as CoverGrant[];
}

/** Can the caller manage this employee? Mirrors the database rules for nicer UI. */
export function canManageEmployee(
  me: { id: string; role: Role },
  emp: Employee,
  managed: Set<string>,
): boolean {
  if (emp.id === me.id) return false;
  if (me.role === "owner") return true;
  if (me.role === "hr") return emp.role !== "owner";
  if (me.role !== "manager") return false;
  if (emp.role === "manager" || emp.role === "hr" || emp.role === "owner") return false;
  return emp.home_store_id !== null && managed.has(emp.home_store_id);
}
