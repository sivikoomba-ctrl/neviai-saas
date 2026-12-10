import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "./session";

export type CurrentUser = { id: string; email: string };

// The signed-in user from the session cookie, or null.
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const store = await cookies();
  const s = verifySession(store.get(SESSION_COOKIE)?.value);
  return s ? { id: s.uid, email: s.email } : null;
}

// Simple in-memory limiter for sign-in / sign-up attempts (per instance).
const attempts = new Map<string, { n: number; until: number }>();
export function tooManyAttempts(key: string, max = 5, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.until < now) {
    attempts.set(key, { n: 1, until: now + windowMs });
    return false;
  }
  a.n += 1;
  return a.n > max;
}

export function clientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown"
  );
}

export function normaliseEmail(e: unknown): string {
  return typeof e === "string" ? e.trim().toLowerCase() : "";
}
