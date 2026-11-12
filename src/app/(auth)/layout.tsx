import { Brand } from "@/components/shared/Brand";

/** Split layout for sign-in and sign-up: a branded panel on the left, the form on the right (panel hidden on phones). */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-panel" aria-label="About Study Grid">
        <div className="auth-brand"><Brand /></div>
        <div className="auth-papers" aria-hidden="true"><i /><i /><i /><div className="auth-cover"><span>Study guide · v1</span><strong>Algorithmique</strong><em>12 of 12 checks</em></div></div>
        <div className="auth-copy">
          <p className="auth-quote">Your exam is already <em>in your past papers.</em></p>
          <ul><li>Every question read and counted</li><li>A complete book, in your language</li><li>Mocks modelled on your real exams</li></ul>
        </div>
      </aside>
      {children}
    </div>
  );
}
