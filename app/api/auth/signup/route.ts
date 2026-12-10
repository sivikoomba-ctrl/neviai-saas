import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp, normaliseEmail, tooManyAttempts } from "@/lib/auth";
import { SESSION_COOKIE, cookieOptions, signSession } from "@/lib/session";

// POST { email, password, orgName } → creates the account, its organization
// (caller becomes owner) and signs in.
export async function POST(request: Request) {
  if (tooManyAttempts(`signup:${clientIp(request.headers)}`)) {
    return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
  }
  const body = await request.json().catch(() => ({}));
  const email = normaliseEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const orgName = typeof body.orgName === "string" ? body.orgName.trim() : "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  if (!orgName) {
    return NextResponse.json({ error: "Organization name is required." }, { status: 400 });
  }
  if (await prisma.user.findUnique({ where: { email } })) {
    return NextResponse.json({ error: "An account with this email already exists. Sign in instead." }, { status: 409 });
  }

  const slug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { email, passwordHash, lastSignInAt: new Date() } });
    const org = await tx.organization.create({
      data: { name: orgName, slug: `${slug}-${Date.now().toString(36)}` },
    });
    await tx.membership.create({ data: { userId: u.id, orgId: org.id, role: "owner" } });
    return u;
  });

  const res = NextResponse.json({ ok: true }, { status: 201 });
  res.cookies.set(SESSION_COOKIE, signSession(user.id, user.email), cookieOptions());
  return res;
}
