// Signed session cookie (replaced Supabase Auth on 2026-12-10).
// Cookie value: base64url(JSON {uid, email, exp}) + "." + HMAC-SHA256 signature.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "saas_session";
export const SESSION_DAYS = 7;

export type Session = { uid: string; email: string; exp: number };

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET missing or too short");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function signSession(uid: string, email: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = Buffer.from(JSON.stringify({ uid, email, exp })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySession(value: string | undefined): Session | null {
  if (!value) return null;
  const dot = value.indexOf(".");
  if (dot < 1) return null;
  const payload = value.slice(0, dot);
  const sig = Buffer.from(value.slice(dot + 1));
  const want = Buffer.from(sign(payload));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    if (typeof s.uid !== "string" || typeof s.email !== "string") return null;
    if (typeof s.exp !== "number" || s.exp < Date.now() / 1000) return null;
    return s;
  } catch {
    return null;
  }
}

export function cookieOptions(maxAge = SESSION_DAYS * 86400) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

// Cloud Run sits behind the Cloudflare Worker, so the request URL's host is the
// run.app one; the public origin comes from the forwarded headers.
export function publicOrigin(headers: Headers, fallbackUrl: string): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  const proto = headers.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : new URL(fallbackUrl).origin;
}
