"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Brand } from "@/components/shared/Brand";

const LINKS: [string, string][] = [["Try it", "#demo"], ["Features", "#features"], ["Inside", "#inside"], ["Pricing & privacy", "#honest"], ["FAQ", "#faq"]];

export function Header({ signedIn }: { signedIn: boolean }) {
  const [solid, setSolid] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const close = () => { if (menu.current) menu.current.open = false; };
  return (
    <header className={`mh${solid ? " is-solid" : ""}`}>
      <div className="mh-in">
        <Brand />
        <nav className="mh-nav" aria-label="Main">
          {LINKS.map(([l, h]) => <a key={h} href={h}>{l}</a>)}
          <Link href="/sample">Sample guide</Link>
          {signedIn ? <Link className="btn btn-accent btn-sm" href="/app">Open workspace</Link> : <><Link href="/login">Sign in</Link><Link className="btn btn-accent btn-sm" href="/signup">Get started</Link></>}
        </nav>
        <details className="mh-menu" ref={menu}>
          <summary aria-label="Open menu">Menu</summary>
          <div className="mh-menu-panel" onClick={close}>
            {LINKS.map(([l, h]) => <a key={h} href={h}>{l}</a>)}
            <Link href="/sample">Sample guide</Link>
            {signedIn ? <Link href="/app">Open workspace</Link> : <><Link href="/login">Sign in</Link><Link className="btn btn-accent" href="/signup">Get started</Link></>}
          </div>
        </details>
      </div>
    </header>
  );
}
