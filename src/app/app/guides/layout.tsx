import Link from "next/link";
import { Brand } from "@/components/shared/Brand";

/** Reading chrome: just the way back. The reader supplies its own contents sidebar. */
export default function GuidesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="topbar no-print">
        <div className="wrap">
          <Brand href="/app" />
          <nav className="nav" aria-label="Workspace">
            <Link href="/app">Overview</Link>
            <Link href="/app/settings/guide">Settings</Link>
          </nav>
        </div>
      </header>
      {children}
    </>
  );
}
