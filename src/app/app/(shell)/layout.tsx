import { Sidebar } from "@/components/app/Sidebar";
import { requireUser } from "@/server/auth";

/** The workspace: persistent sidebar + page. Reader and practice have their own slimmer chrome. */
export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="shell">
      <Sidebar user={user} />
      <div className="shell-main">{children}</div>
    </div>
  );
}
