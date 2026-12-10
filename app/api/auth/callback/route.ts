import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, cookieOptions, publicOrigin, signSession } from "@/lib/session";

// Google OAuth callback: check state, swap the code for tokens (server-to-server over TLS,
// so the id_token payload can be read directly), then find or create the account.
// A Google account with no organization yet lands on the app and is asked to set one up
// (same as under Supabase).
export async function GET(request: NextRequest) {
  const origin = publicOrigin(request.headers, request.url);
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const fail = (why: string) =>
    NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(why)}`);

  if (!code || !state || state !== request.cookies.get("saas_oauth_state")?.value) {
    return fail("Google sign-in failed. Please try again.");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: `${origin}/api/auth/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    console.error("Google token exchange failed:", tokenRes.status, await tokenRes.text());
    return fail("Google sign-in failed. Please try again.");
  }
  const { id_token } = (await tokenRes.json()) as { id_token?: string };
  let claims: { sub?: string; email?: string; email_verified?: boolean; aud?: string } = {};
  try {
    claims = JSON.parse(Buffer.from((id_token || "").split(".")[1] || "", "base64url").toString());
  } catch {
    return fail("Google sign-in failed. Please try again.");
  }
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID || !claims.email_verified || !claims.sub || !claims.email) {
    return fail("Google did not confirm this email address.");
  }
  const email = claims.email.toLowerCase();

  // Match by Google id first, then by (verified) email; otherwise create the account.
  let user =
    (await prisma.user.findUnique({ where: { googleSub: claims.sub } })) ??
    (await prisma.user.findUnique({ where: { email } }));
  if (user) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { googleSub: claims.sub, lastSignInAt: new Date() },
    });
  } else {
    user = await prisma.user.create({
      data: { email, googleSub: claims.sub, lastSignInAt: new Date() },
    });
  }

  const res = NextResponse.redirect(`${origin}/`);
  res.cookies.set(SESSION_COOKIE, signSession(user.id, user.email), cookieOptions());
  res.cookies.set("saas_oauth_state", "", { path: "/api/auth/", maxAge: 0 });
  return res;
}
