import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { hasRoleAtLeast, type Role } from "./roles";

export type Profile = {
  id: string;
  org_id: string;
  full_name: string;
  role: Role;
  active: boolean;
  home_store_id: string | null;
};

// Every protected page calls this. RLS returns no profile for a deactivated user,
// so they are signed out on their next request even with a valid session.
export async function requireProfile(minRole: Role = "cashier"): Promise<Profile> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, org_id, full_name, role, active, home_store_id")
    .eq("id", userData.user.id)
    .maybeSingle<Profile>();

  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    redirect("/login?reason=inactive");
  }
  if (!hasRoleAtLeast(profile.role, minRole)) redirect("/?reason=forbidden");
  return profile;
}
