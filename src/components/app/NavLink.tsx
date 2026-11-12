"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Sidebar link that marks itself current. `match` decides how much of the path counts. */
export function NavLink({ href, match = "exact", children, className = "" }: { href: string; match?: "exact" | "prefix"; children: React.ReactNode; className?: string }) {
  const path = usePathname();
  const on = match === "exact" ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} className={`navlink ${className}`} aria-current={on ? "page" : undefined}>
      {children}
    </Link>
  );
}
