import Link from "next/link";
import { Brand } from "@/components/shared/Brand";
import { Rich } from "@/components/shared/Rich";
import { AI_CATALOG } from "@/lib/ai-catalog";
import { guideCss, themeCss } from "@/lib/guide-css";
import { DEFAULT_PREFS, applyPrefsPatch } from "@/lib/prefs";
import { renderSection } from "@/lib/render";
import { previewSection } from "@/lib/sample";
import { providerStatus } from "@/server/ai/provider";

const FAQ: [string, string][] = [
  ["Is it free?", "Creating an account is free, and the evidence analysis, inventory and study plan cost nothing to run. Written chapters, solutions, drills and mocks need a language model: use the instance’s, or bring your own key. Several providers have free tiers; their limits are theirs and can change."],
  ["What happens to my files?", "They are stored privately, per account, unmodified, and served only to you. Deleting a file, a project or your account removes them immediately. Nothing you upload is used to train shared models. If you use a hosted model, the text is sent to that provider to write your guide, and the app tells you which."],
  ["Does it work without an AI model?", "Yes, partly: you get the inventory, the exhaustive evidence analysis, the priority matrix, your real papers as extracted, source extracts per chapter, and a dated study plan. Written explanations, solutions, drills and mock papers are marked “not produced”. Nothing is faked."],
  ["Which languages and file types?", "English, French and Arabic, alone or paired, with right-to-left support and your course’s own terms kept next to the translation. PDF, DOCX, PPTX, plain text and images. Scans need OCR, which is only available with a vision-capable model."],
  ["Can it promise a good mark?", "No. A guide is a study aid. Priorities show what your papers emphasised, not what will appear, and low-yield topics can still be examined. The night-before mode says so too."],
  ["Is my work saved across devices?", "Yes. Preferences, reading progress, bookmarks, notes and attempts sync to your account, and every guide version keeps the settings it was generated with."],
];

export function Facts() {
  return (
    <section className="facts" aria-label="At a glance">
      <div className="facts-in">
        <div><strong>100%</strong><span>of supplied exam, interro, TD and TP questions read. No sampling.</span></div>
        <div><strong>20+</strong><span>new problems per chapter, each with a worked solution.</span></div>
        <div><strong>6 + 10</strong><span>mock interros and mock exams, modelled on your real ones.</span></div>
        <div><strong>0</strong><span>invented sources. Missing evidence is labelled, not filled in.</span></div>
      </div>
    </section>
  );
}

const VIS: Record<string, React.ReactNode> = {
  evidence: <div className="v-bars" aria-hidden="true"><i style={{ height: "92%" }}><b>Must</b></i><i style={{ height: "58%" }}><b>High</b></i><i style={{ height: "24%" }}><b>Low</b></i></div>,
  book: <div className="v-book" aria-hidden="true"><i /><i /><i /><em>Ch. 1</em></div>,
  prov: <div className="v-tags" aria-hidden="true"><span className="t-src">From your files</span><span className="t-gen">Generated</span><span className="t-src">p. 3 · TD2</span></div>,
  practice: <div className="v-practice" aria-hidden="true"><strong>20+</strong><span>per chapter</span><code>01:30:00</code></div>,
  shape: <div className="v-chips" aria-hidden="true"><span>Detailed</span><span>Night before</span><span>EN</span><span>FR</span><span dir="rtl">عربى</span><span>Dark</span></div>,
  kubo: <img className="v-kubo" src="/kubo/wow.webp" alt="" aria-hidden="true" width={150} height={150} loading="lazy" />,
  verify: <ul className="v-checks" aria-hidden="true"><li>Counts match</li><li>Anchors resolve</li><li>Arithmetic recomputed</li><li className="gap">1 gap stated</li></ul>,
};
const BENTO: [string, string, string, string, string][] = [
  ["evidence", "b-wide", "Evidence before writing", "Every exam, interro, TD and TP question is read and counted first. Weights and priorities come from your papers, with the denominator shown.", ""],
  ["book", "", "A real book, not a summary", "Chapters that define every symbol and show every step.", ""],
  ["prov", "", "Honest provenance", "Your questions, generated practice and written solutions are labelled differently, everywhere.", ""],
  ["practice", "b-wide", "Practice that looks like your exam", "20+ new problems per chapter, six mock interros and ten mock exams modelled on yours, with marking schemes and a coverage check.", ""],
  ["shape", "", "Yours to shape", "Five sizes from Detailed to Night Before. English, French or Arabic, even together.", ""],
  ["verify", "", "Verified, and honest about gaps", "Every guide ships a verification report. What could not be checked says so.", ""],
  ["kubo", "", "Kubo has your back", "Your owl study buddy cheers when a guide is ready, reacts to mock scores, and tells you to go to sleep.", ""],
];

const TICKER = ["PDF", "DOCX", "PPTX", "Plain text", "Images", "TD", "TP", "Interro", "Exam", "Course notes", "Corrections", "English", "Français", "العربية"];

export function Marquee() {
  const row = TICKER.map((t, i) => <span key={i}>{t}<i aria-hidden="true">✦</i></span>);
  return (
    <div className="marquee" aria-label="Works with courses, TDs, TPs, interros and exams as PDF, DOCX, PPTX, text and images, in English, French and Arabic">
      <div className="marquee-track" aria-hidden="true"><div>{row}</div><div>{row}</div></div>
    </div>
  );
}

export function Features() {
  return (
    <section className="sec" id="features" aria-labelledby="feat-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">what you get (a lot)</p><h2 id="feat-h"><Rich text="Everything a study book needs, *from your own [course].*" /></h2><p>Built around how exams actually work: what is tested, how often, and how it is asked.</p></div>
        <div className="bento">
          {BENTO.map(([k, cls, t, p]) => (
            <article key={k} className={`bcell spot reveal ${cls}`}>
              <div className="bvis">{VIS[k]}</div>
              <h3>{t}</h3><p>{p}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Inside() {
  const prefs = applyPrefsPatch(DEFAULT_PREFS, { visual: { theme: "light" } });
  const sample = renderSection(previewSection(prefs), { prefs, sources: { F1: { label: "F1 · sample-course.pdf" } } });
  return (
    <section className="sec sec-alt" id="inside" aria-labelledby="in-h">
      <div className="sec-in inside">
        <div className="reveal">
          <p className="eyebrow-light">Inside a guide</p>
          <h2 id="in-h" className="h-xl"><Rich text="A book you can *study from [alone].*" seed={3} /></h2>
          <ul>
            <li>Notation defined before it is used; formulas come with where they come from.</li>
            <li>Diagrams carry a text description; answers stay folded until you want them.</li>
            <li><strong>From your files</strong> and <strong>Generated</strong> labels on every question.</li>
            <li>Citations down to the file and page, and a verification report.</li>
            <li>Arabic renders right-to-left; formulas and code stay left-to-right.</li>
          </ul>
          <Link className="btn btn-accent" href="/sample">Try the settings on a sample</Link>
        </div>
        <div className="reveal">
          <style>{themeCss(prefs, ".mk-guide") + guideCss}</style>
          <div className="inside-notes" aria-hidden="true">
            <span className="in-note n1">defines every symbol ↓</span>
            <span className="in-note n2">← your source, file + page</span>
            <span className="in-note n3">answers stay folded ↓</span>
          </div>
          <div className="inside-frame" style={{ background: "#fff" }}>
            <div className="inside-bar" aria-hidden="true"><i /><i /><i /></div>
            <div className="guide mk-guide" style={{ background: "var(--g-bg)" }} tabIndex={0} role="region" aria-label="Sample guide excerpt" dangerouslySetInnerHTML={{ __html: sample.html }} />
          </div>
          <p className="film-fine" style={{ marginTop: "0.7rem" }}>Sample content written for this page. It is not from anyone&apos;s course.</p>
        </div>
      </div>
    </section>
  );
}

export function Honest() {
  const st = providerStatus();
  return (
    <section className="sec sec-alt" id="honest" aria-labelledby="ho-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">pricing, privacy, plainly</p><h2 id="ho-h"><Rich text="The *[honest] stuff.*" seed={5} /></h2></div>
        <div className="ledger reveal">
          <article className="ledger-col">
            <h3>Free, always</h3>
            <ul>
              <li>Upload, inventory and duplicate detection</li>
              <li>The full evidence analysis and priority matrix</li>
              <li>Your real papers, sorted by chapter, and a dated study plan</li>
            </ul>
            <h3>Costs money, only with AI</h3>
            <ul>
              <li>Chapters, solutions, drills and mocks are written by a language model, with a token estimate before you start</li>
              <li>Or bring your own key, closer to free:</li>
            </ul>
            <div className="chips">{AI_CATALOG.map((c) => <span key={c.id} className={`chip${c.tier === "free-tier" ? " chip-free" : ""}`}>{c.label}</span>)}</div>
            <p className="ledger-now"><strong>This instance right now:</strong> {st.label}. {st.note}</p>
          </article>
          <article className="ledger-col">
            <h3>Your files are yours</h3>
            <ul>
              <li>Stored privately per account, served only to you</li>
              <li>Originals never modified; delete anything, any time</li>
              <li>Nothing you upload trains shared models</li>
              <li>With a hosted model, your text goes to that provider to write the guide, and the app always shows which one</li>
              <li>Export everything we hold about you, whenever</li>
            </ul>
            <p className="ledger-promise">Vice is a study aid. It can&apos;t promise a mark, and low-priority topics can still show up.</p>
          </article>
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section className="sec" id="faq" aria-labelledby="fq-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">questions you were about to ask</p><h2 id="fq-h"><Rich text="Straight *[answers].*" seed={6} /></h2></div>
        <div className="faq faq-grid reveal">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </div>
    </section>
  );
}

export function FinalCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="sec final" aria-labelledby="fc-h">
      <div className="sec-in final-in">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="final-kubo kubo-bob" src="/kubo/wave.webp" alt="" aria-hidden="true" width={260} height={260} loading="lazy" />
        <div className="final-copy reveal">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="final-logo" src="/brand/vice-logo.svg" alt="Vice" width={420} height={189} loading="lazy" />
          <h2 id="fc-h"><Rich text="Start with the module *that [scares] you most.*" seed={8} /></h2>
          <p>Free to start. Your first analysis takes minutes, not an all-nighter.</p>
          <div className="film-cta">
            <a className="btn btn-accent btn-lg" href={signedIn ? "/app" : "/signup"}>{signedIn ? "Open your workspace" : "Create a free account"}</a>
            <a className="btn btn-ghost-light btn-lg" href="#demo">Try the demo first</a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer({ signedIn }: { signedIn: boolean }) {
  return (
    <footer className="mf">
      <div className="mf-in">
        <div><Brand /><p style={{ color: "var(--muted)", fontSize: "0.9rem", maxWidth: "26rem", marginTop: "0.8rem" }}>A study book built from your own course files. Generated content is always labelled.</p></div>
        <div><h4>Product</h4><ul><li><a href="#demo">Try it</a></li><li><a href="#features">Features</a></li><li><a href="#inside">Inside a guide</a></li><li><Link href="/sample">Sample guide</Link></li></ul></div>
        <div><h4>Trust</h4><ul><li><a href="#honest">Pricing &amp; privacy</a></li><li><a href="#faq">FAQ</a></li></ul></div>
        <div><h4>Account</h4><ul>{signedIn ? <li><Link href="/app">Workspace</Link></li> : <><li><Link href="/login">Sign in</Link></li><li><Link href="/signup">Create account</Link></li></>}</ul></div>
      </div>
      <p className="mf-note">Vice is a study aid and cannot promise a mark. Billing is not implemented.</p>
    </footer>
  );
}
