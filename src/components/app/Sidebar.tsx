import Link from "next/link";
import { logoutAction } from "@/app/actions";
import { Brand } from "@/components/shared/Brand";
import type { User } from "@/server/auth";
import { providerStatusFor } from "@/server/ai/provider";
import { listProjects } from "@/server/repo";
import { MobileMenu } from "./MobileMenu";
import { NavLink } from "./NavLink";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ICONS = {
  home: "M3 9.5 10 3l7 6.5V17a1 1 0 0 1-1 1h-3.5v-5h-5v5H4a1 1 0 0 1-1-1z",
  plus: "M10 4v12M4 10h12",
  guide: "M4 4.5A1.5 1.5 0 0 1 5.5 3H16v13H5.5A1.5 1.5 0 0 0 4 17.5zM4 17.5A1.5 1.5 0 0 1 5.5 16H16",
  ai: "M10 2v3M10 15v3M2 10h3M15 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2M10 7.5l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z",
  user: "M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 17a6.5 6.5 0 0 1 13 0",
};

/** The navigation itself, rendered twice (desktop sidebar, mobile drawer) from one source. */
export async function NavContent({ user }: { user: User }) {
  const projects = (await listProjects(user.id)).slice(0, 8);
  const st = await providerStatusFor(user.id);
  return (
    <>
      <nav aria-label="Workspace" className="side-group">
        <NavLink href="/app"><Icon d={ICONS.home} />Overview</NavLink>
        <NavLink href="/app/projects/new"><Icon d={ICONS.plus} />New project</NavLink>
      </nav>
      <nav aria-label="Projects" className="side-group">
        <p className="side-label">Projects</p>
        {projects.length === 0 && <p className="side-empty">No projects yet.</p>}
        {projects.map((p) => (
          <NavLink key={p.id} href={`/app/projects/${p.id}`} match="prefix" className="navlink-project">
            <span className={`dot ${p.guideCount ? "done" : p.fileCount ? "on" : ""}`} aria-hidden="true" />
            <span className="navlink-text">{p.name}</span>
            {p.guideCount > 0 && <span className="sr-only"> (guide ready)</span>}
          </NavLink>
        ))}
      </nav>
      <nav aria-label="Settings" className="side-group">
        <p className="side-label">Settings</p>
        <NavLink href="/app/settings/guide"><Icon d={ICONS.guide} />Guide defaults</NavLink>
        <NavLink href="/app/settings/ai"><Icon d={ICONS.ai} />AI model</NavLink>
        <NavLink href="/app/settings/account"><Icon d={ICONS.user} />Account &amp; data</NavLink>
      </nav>
      <div className="side-foot">
        <Link href="/app/settings/ai" className={`modelchip ${st.configured && st.id !== "fixture" ? "" : "off"}`} title={st.note}>
          <span className="dot on" aria-hidden="true" />
          <span>{st.configured ? st.label : "No model set up"}</span>
        </Link>
        <div className="side-user">
          <span className="avatar" aria-hidden="true">{(user.name || user.email)[0]?.toUpperCase()}</span>
          <span className="side-user-text"><strong>{user.name}</strong><small>{user.email}</small></span>
          <form action={logoutAction}><button className="btn btn-sm btn-ghost" aria-label="Sign out">Sign out</button></form>
        </div>
      </div>
    </>
  );
}

export async function Sidebar({ user }: { user: User }) {
  return (
    <>
      <aside className="side no-print">
        <div className="side-brand"><Brand href="/app" /></div>
        <NavContent user={user} />
      </aside>
      <header className="mbar no-print">
        <Brand href="/app" />
        <MobileMenu><NavContent user={user} /></MobileMenu>
      </header>
    </>
  );
}
