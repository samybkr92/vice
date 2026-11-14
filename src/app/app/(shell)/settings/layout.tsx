import { NavLink } from "@/components/app/NavLink";
import { PageHeader } from "@/components/shared/PageHeader";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="page-wrap">
      <PageHeader eyebrow="Settings" title="Make it yours" description="Defaults sync across your devices. Each project can override them." />
      <nav className="subtabs" aria-label="Settings sections">
        <NavLink href="/app/settings/guide" className="subtab">Guide defaults</NavLink>
        <NavLink href="/app/settings/ai" className="subtab">AI model</NavLink>
        <NavLink href="/app/settings/account" className="subtab">Account &amp; data</NavLink>
      </nav>
      <div className="sheet subtab-body">{children}</div>
    </main>
  );
}
