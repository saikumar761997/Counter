"use client";
import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

// Publishable key only. RLS decides what the signed-in user can do.
export function createBrowser() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
}
