import { getCurrentUser as currentUser } from "./auth";
import { prisma } from "./prisma";

export async function getOrgId(): Promise<string> {
  const user = await currentUser();
  if (!user) {
    console.error("getOrgId: no user");
    throw new Error("Unauthorized");
  }

  const membership = await prisma.membership.findFirst({
    where: { userId: user.id },
    select: { orgId: true },
  });

  if (!membership) {
    console.error("getOrgId: no membership for user", user.id);
    throw new Error("No organization");
  }
  return membership.orgId;
}

export async function getCurrentUser() {
  return currentUser();
}
