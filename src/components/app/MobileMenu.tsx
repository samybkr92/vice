"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Mobile navigation drawer. A plain <details> (works without JS) that also closes itself after you navigate. */
export function MobileMenu({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  return (
    <details className="mmenu" ref={ref}>
      <summary aria-label="Open menu"><span aria-hidden="true">☰</span> Menu</summary>
      <div className="mmenu-panel">{children}</div>
    </details>
  );
}
