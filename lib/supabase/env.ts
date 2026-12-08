// The project URL and publishable key are public by design (RLS protects the data),
// so they ship as defaults; env vars override them for other environments.
// The service-role/secret key never goes here or in any NEXT_PUBLIC_* var.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://xszufblirwwviuedhvvw.supabase.co";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_WLTyZ2kcUL5KopGrc5NFMA_6cZfg0Y7";
