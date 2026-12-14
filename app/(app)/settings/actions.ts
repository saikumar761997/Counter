"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidPin, generatePin, normalizeUsPhone, toLoginEmail } from "@/lib/login-id";
import { parseDollars } from "@/lib/money";
import { CHANGE_SAFE, DEFAULT_UNITS } from "@/lib/change-safe";
import { ROLES, isOffice, type Role } from "@/lib/roles";
import { canManageEmployee, getEmployee, listManagedStoreIds } from "@/lib/data";

const NO_SECRET =
  "The server is missing SUPABASE_SECRET_KEY, so logins can't be created yet. Add it in Vercel.";

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function num(form: FormData, key: string): number | null {
  const v = str(form, key);
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function back(path: string, params: Record<string, string>): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(params).toString()}`);
}

// ---------------------------------------------------------------- Stores

export async function saveStore(form: FormData) {
  const me = await requireProfile("manager");
  const id = str(form, "id");
  const path = id ? `/settings/stores/${id}` : "/settings/stores";
  const name = str(form, "name");
  if (!name) back(path, { error: "Store name is required." });
  const tolerance = parseDollars(str(form, "tolerance") || "10");
  if (tolerance === null || tolerance < 0) back(path, { error: "Tolerance must be a dollar amount." });

  const units: Record<string, number> = {};
  for (const d of CHANGE_SAFE) {
    const v = parseDollars(str(form, `unit_${d.key}`) || String(DEFAULT_UNITS[d.key] / 100));
    if (v === null || v <= 0) back(path, { error: `Enter the dollar value of one ${d.label.replace(/s$/, "")}.` });
    units[d.key] = v;
  }

  const opensAt = str(form, "opens_at");
  if (opensAt && !/^\d{1,2}:\d{2}$/.test(opensAt)) back(path, { error: "Enter the opening time like 6:00 AM." });
  const alertRaw = str(form, "open_alert_minutes");
  const alertMinutes = alertRaw ? Number(alertRaw) : null;
  if (alertMinutes !== null && ![30, 60, 120, 180].includes(alertMinutes)) back(path, { error: "Pick when to be told." });
  if (alertMinutes !== null && !opensAt) back(path, { error: "Set the opening time first, or turn the notice off." });

  const row = {
    opens_at: opensAt || null,
    open_alert_minutes: alertMinutes,
    change_safe_units: units,
    name,
    number: str(form, "number") || null,
    address: str(form, "address") || null,
    lat: num(form, "lat"),
    lng: num(form, "lng"),
    geofence_m: num(form, "geofence_m") ?? 200,
    tolerance_cents: tolerance,
  };

  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("stores").update(row).eq("id", id);
    if (error) back(path, { error: "Couldn't save the store. " + error.message });
  } else {
    if (me.role !== "owner") back(path, { error: "Only the owner adds stores." });
    const { error } = await supabase.from("stores").insert({ ...row, org_id: me.org_id });
    if (error) back(path, { error: "Couldn't add the store. " + error.message });
  }
  revalidatePath("/settings/stores");
  back("/settings/stores", { msg: `Saved ${name}.` });
}

/** One-tap location from the store page. Empty lat/lng = keep the location, change only the radius. */
export async function setStoreLocation(form: FormData) {
  await requireProfile("manager");
  const id = str(form, "id");
  const to = str(form, "back").startsWith("/") ? str(form, "back") : `/stores/${id}`;
  const radius = num(form, "geofence_m");
  const lat = num(form, "lat");
  const lng = num(form, "lng");
  if (radius === null || radius < 50 || radius > 2000) back(to, { error: "Pick a radius between 50 and 2000 m." });
  if ((lat !== null && Math.abs(lat) > 90) || (lng !== null && Math.abs(lng) > 180)) back(to, { error: "That location looks wrong. Try again." });
  const patch: Record<string, number> = { geofence_m: radius };
  if (lat !== null && lng !== null) Object.assign(patch, { lat, lng });
  const { error } = await (await createClient()).from("stores").update(patch).eq("id", id);
  if (error) back(to, { error: "Couldn't save the location." });
  revalidatePath(to);
  back(to, { msg: lat !== null ? "Store location saved." : "Radius saved." });
}

// ---------------------------------------------------------------- Employees

export type InviteState = { error: string | null; created?: { id: string; name: string; login: string; pin: string } };

export async function inviteEmployee(_prev: InviteState, form: FormData): Promise<InviteState> {
  const me = await requireProfile("manager");
  const name = str(form, "full_name");
  const loginInput = str(form, "login");
  const role = str(form, "role") as Role;
  const home = str(form, "home_store_id");
  const allowed = form.getAll("allowed").map(String);
  const manages = form.getAll("manages").map(String);

  if (!name) return { error: "Enter their name." };
  if (!ROLES.includes(role)) return { error: "Pick a role." };
  if (!home) return { error: "Pick a home store." };
  const loginEmail = toLoginEmail(loginInput);
  if (!loginEmail) return { error: "Enter an email or a 10-digit phone number." };
  const isEmail = loginInput.includes("@");

  const admin = createAdminClient();
  if (!admin) return { error: NO_SECRET };

  const chosen = str(form, "pin");
  if (chosen && !isValidPin(chosen)) return { error: "PIN must be exactly 6 digits." };
  const pin = chosen || generatePin();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: loginEmail,
    password: pin,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    const taken = createErr?.message.toLowerCase().includes("already");
    return { error: taken ? "Someone already uses that email or phone." : `Couldn't create the login. ${createErr?.message ?? ""}` };
  }

  // Attach as the signed-in manager/owner: the database checks their permissions.
  const supabase = await createClient();
  const { error: attachErr } = await supabase.rpc("attach_employee", {
    p_user_id: created.user.id,
    p_full_name: name,
    p_email: isEmail ? loginEmail : "",
    p_phone: isEmail ? "" : (normalizeUsPhone(loginInput) ?? ""),
    p_role: role,
    p_home_store: home,
    p_allowed: allowed,
    p_manages: isOffice(me.role) && role === "manager" ? manages : [],
  });
  if (attachErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: attachErr.message };
  }

  revalidatePath("/settings/employees");
  return {
    error: null,
    created: { id: created.user.id, name, login: isEmail ? loginEmail : loginInput, pin },
  };
}

async function loadManageable(empId: string) {
  const me = await requireProfile("manager");
  const emp = await getEmployee(empId);
  const managed = await listManagedStoreIds(me.id, me.role);
  if (!emp || !canManageEmployee(me, emp, managed)) {
    back("/settings/employees", { error: "You can't change that employee." });
  }
  return { me, emp, managed };
}

export async function updateEmployee(form: FormData) {
  const empId = str(form, "id");
  const { me, emp, managed } = await loadManageable(empId);
  const path = `/settings/employees/${empId}`;
  const role = str(form, "role") as Role;
  const home = str(form, "home_store_id") || null;
  if (!ROLES.includes(role)) back(path, { error: "Pick a role." });
  if (me.role === "manager" && (role === "manager" || role === "hr" || role === "owner")) {
    back(path, { error: "Only the owner or HR can make someone a manager." });
  }
  if (me.role !== "owner" && role === "owner" && emp.role !== "owner") back(path, { error: "Only the owner can make someone an owner." });

  const phoneRaw = str(form, "contact_phone");
  const contactPhone = phoneRaw ? normalizeUsPhone(phoneRaw) : null;
  if (phoneRaw && !contactPhone) back(`${path}/edit`, { error: "Enter a 10-digit phone number." });

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: str(form, "full_name") || emp.full_name, role, home_store_id: home, contact_phone: contactPhone })
    .eq("id", empId);
  if (error) back(path, { error: error.message });

  // Allowed stores: only touch stores the caller manages.
  const wantAllowed = new Set(form.getAll("allowed").map(String).filter((s) => s !== home)); // home is implied
  const { data: current } = await supabase
    .from("store_access")
    .select("store_id, kind")
    .eq("user_id", empId);
  const have = (kind: string) =>
    new Set((current ?? []).filter((r) => r.kind === kind).map((r) => r.store_id as string));

  const syncKind = async (kind: "allowed" | "manages", want: Set<string>) => {
    const has = have(kind);
    const add = [...want].filter((s) => !has.has(s) && managed.has(s));
    const remove = [...has].filter((s) => !want.has(s) && managed.has(s));
    if (add.length) {
      const { error: e } = await supabase
        .from("store_access")
        .insert(add.map((store_id) => ({ org_id: me.org_id, user_id: empId, store_id, kind })));
      if (e) back(path, { error: e.message });
    }
    if (remove.length) {
      const { error: e } = await supabase
        .from("store_access")
        .delete()
        .eq("user_id", empId)
        .eq("kind", kind)
        .in("store_id", remove);
      if (e) back(path, { error: e.message });
    }
  };

  await syncKind("allowed", wantAllowed);
  if (isOffice(me.role)) {
    await syncKind("manages", role === "manager" ? new Set(form.getAll("manages").map(String)) : new Set());
  }

  revalidatePath(path);
  back(path, { msg: "Saved." });
}

export async function setEmployeeActive(form: FormData) {
  const empId = str(form, "id");
  const active = str(form, "active") === "true";
  await loadManageable(empId);
  const path = `/settings/employees/${empId}`;

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ active }).eq("id", empId);
  if (error) back(path, { error: error.message });

  // The database already blocks a deactivated user on every request (RLS checks
  // profiles.active). Banning also stops their session from refreshing.
  const admin = createAdminClient();
  if (admin) {
    await admin.auth.admin.updateUserById(empId, { ban_duration: active ? "none" : "876000h" });
  }
  revalidatePath(path);
  back(path, { msg: active ? "Reactivated." : "Deactivated. They lost access immediately." });
}

export type PinState = { error: string | null; pin?: string };

export async function resetPin(_prev: PinState, form: FormData): Promise<PinState> {
  const empId = str(form, "id");
  await loadManageable(empId);
  const chosen = str(form, "pin");
  if (chosen && !isValidPin(chosen)) return { error: "PIN must be exactly 6 digits." };
  const admin = createAdminClient();
  if (!admin) return { error: NO_SECRET };
  const pin = chosen || generatePin();
  const { error } = await admin.auth.admin.updateUserById(empId, { password: pin });
  if (error) return { error: error.message };
  return { error: null, pin };
}

// ---------------------------------------------------------------- Cover shifts

export async function grantCover(form: FormData) {
  const me = await requireProfile("manager");
  const empId = str(form, "id");
  const storeId = str(form, "store_id");
  const path = `/settings/employees/${empId}`;
  if (!storeId) back(path, { error: "Pick the store they're covering." });

  const supabase = await createClient();
  const { error } = await supabase.from("cover_grants").insert({
    org_id: me.org_id,
    user_id: empId,
    store_id: storeId,
    granted_by: me.id,
  });
  if (error) back(path, { error: "Couldn't grant cover. " + error.message });
  revalidatePath(path);
  back(path, { msg: "Cover granted. It ends when they clock out (or after 16 hours)." });
}

export async function endCover(form: FormData) {
  await requireProfile("manager");
  const empId = str(form, "id");
  const coverId = str(form, "cover_id");
  const path = `/settings/employees/${empId}`;
  const supabase = await createClient();
  const { error } = await supabase
    .from("cover_grants")
    .update({ ended_at: new Date().toISOString() })
    .eq("id", coverId);
  if (error) back(path, { error: error.message });
  revalidatePath(path);
  back(path, { msg: "Cover ended." });
}
