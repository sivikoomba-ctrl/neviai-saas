import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp, normaliseEmail, tooManyAttempts } from "@/lib/auth";
import { SESSION_COOKIE, cookieOptions, signSession } from "@/lib/session";

// POST { email, password } → sets the session cookie.
export async function POST(request: Request) {
  if (tooManyAttempts(`login:${clientIp(request.headers)}`)) {
    return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
  }
  const body = await request.json().catch(() => ({}));
  const email = normaliseEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const ok = user?.passwordHash ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !ok) {
    const msg = user && !user.passwordHash
      ? "This account signs in with Google."
      : "Invalid email or password.";
    return NextResponse.json({ error: msg }, { status: 401 });
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastSignInAt: new Date() } });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, signSession(user.id, user.email), cookieOptions());
  return res;
}
