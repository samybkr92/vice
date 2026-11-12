import Link from "next/link";
import { Brand } from "@/components/shared/Brand";
import { PrefsEditor } from "@/components/settings/PrefsEditor";
import { DEFAULT_PREFS } from "@/lib/prefs";
import { currentUser } from "@/server/auth";

export const metadata = { title: "Sample guide" };

export default async function Sample() {
  const user = await currentUser();
  return (
    <>
      <header className="topbar"><div className="wrap"><Brand /><nav className="nav" aria-label="Main">{user ? <Link className="btn btn-sm btn-primary" href="/app">Open workspace</Link> : <><Link href="/login">Sign in</Link><Link className="btn btn-sm btn-primary" href="/signup">Get started</Link></>}</nav></div></header>
      <main id="main" className="wrap page">
        <p className="eyebrow">Sample</p>
        <h1>Try the guide settings on a sample page</h1>
        <p className="muted" style={{ maxWidth: "46rem" }}>Change size, language, style and look, and watch the excerpt on the right change. This excerpt is sample content written for this page. {user ? "You are signed in, so use Settings in your workspace to change your real defaults; this page keeps its own copy in your browser." : "As a guest your choices are saved in this browser only, and move to your account when you sign up."}</p>
        <PrefsEditor initial={DEFAULT_PREFS} revision={0} mode="guest" />
      </main>
    </>
  );
}
