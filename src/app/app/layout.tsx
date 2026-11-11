import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/actions";
import { Brand } from "@/components/Brand";
import { requireUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!user.onboarded) redirect("/onboarding");
  return (
    <>
      <header className="topbar no-print">
        <div className="wrap">
          <Brand href="/app" />
          <nav className="nav" aria-label="Workspace">
            <Link href="/app">Projects</Link>
            <Link href="/app/projects/new">New project</Link>
            <Link href="/app/settings">Settings</Link>
            <form action={logoutAction}>
              <button className="btn btn-sm btn-ghost" title={user.email}>Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      {children}
    </>
  );
}
