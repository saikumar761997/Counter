// Turns what the employee types (email or US phone) into the Supabase login email.
// Phone users get a synthetic email so no SMS provider is needed.
export const PHONE_LOGIN_DOMAIN = "phone.counter.app";

export function normalizeUsPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function toLoginEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  if (v.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
  }
  const phone = normalizeUsPhone(v);
  return phone ? `${phone}@${PHONE_LOGIN_DOMAIN}` : null;
}

export function isValidPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

/** Random 6-digit PIN for new accounts (shown once to the manager). */
export function generatePin(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}
