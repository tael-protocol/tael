import { redirect } from "next/navigation";
import DashboardShell from "@/components/site/DashboardShell";
import { currentUser, NotAuthenticatedError, NoWorkspaceError } from "@/lib/auth/workspace";

/**
 * Every dashboard route is behind this layout, so the check lives here rather
 * than in each page — a route added later is protected by default instead of
 * by remembering.
 *
 * Checked on the server before render. A client-side guard would ship the
 * dashboard HTML to a signed-out visitor and then flash it away, and every
 * fetch inside it would 401 anyway.
 */
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  try {
    await currentUser();
  } catch (err) {
    if (err instanceof NotAuthenticatedError) redirect("/sign-in");
    if (err instanceof NoWorkspaceError) redirect("/no-workspace");
    throw err;
  }

  return <DashboardShell>{children}</DashboardShell>;
}
