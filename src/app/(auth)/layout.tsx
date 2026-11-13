import { Brand } from "@/components/shared/Brand";
import { Cut } from "@/components/shared/Rich";

/** Sign-in and sign-up: a corkboard with Kubo and pinned notes on the left, the form on the right (form only on phones). */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-panel" aria-label="About Study Grid">
        <div className="auth-brand"><Brand /></div>
        <div className="auth-papers">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="auth-kubo kubo-bob" src="/kubo/wave.webp" alt="Kubo, the Study Grid owl, waving" width={300} height={300} />
        </div>
        <div className="auth-copy">
          <p className="auth-quote">Your exam is already in your <Cut text="past papers" seed={4} /></p>
          <ul><li>every question, read</li><li>a real book, in your language</li><li>mocks like the real thing</li></ul>
        </div>
      </aside>
      {children}
    </div>
  );
}
