"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isValidPin, toLoginEmail } from "@/lib/login-id";

export type LoginState = { error: string | null };

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const id = String(form.get("id") ?? "");
  const pin = String(form.get("pin") ?? "");
  const email = toLoginEmail(id);
  if (!email) return { error: "Enter your email or 10-digit phone number." };
  if (!isValidPin(pin)) return { error: "Your PIN is 6 digits." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: pin });
  if (error) return { error: "That email/phone and PIN don't match." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
