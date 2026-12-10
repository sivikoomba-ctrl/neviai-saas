import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { publicOrigin } from "@/lib/session";

const OAUTH_STATE_COOKIE = "saas_oauth_state";

// Start Google sign-in (neviai-auth web client). Redirect URI: <origin>/api/auth/callback
export async function GET(request: NextRequest) {
  const origin = publicOrigin(request.headers, request.url);
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    redirect_uri: `${origin}/api/auth/callback`,
    response_type: "code",
    scope: "openid email",
    state,
    prompt: "select_account",
  }).toString();

  const res = NextResponse.redirect(url.toString());
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/",
    maxAge: 600,
  });
  return res;
}
