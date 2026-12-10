import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function RootPage() {
  const user = await getCurrentUser();

  if (user) {
    // User is authenticated - the (app) route group handles the dashboard
    // This page shouldn't normally be hit since (app)/page.tsx handles /
    redirect("/contacts");
  } else {
    redirect("/login");
  }
}
