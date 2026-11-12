import Link from "next/link";
import { Brand } from "@/components/shared/Brand";
import { AI_CATALOG } from "@/lib/ai-catalog";
import { guideCss, themeCss } from "@/lib/guide-css";
import { DEFAULT_PREFS, applyPrefsPatch } from "@/lib/prefs";
import { renderSection } from "@/lib/render";
import { previewSection } from "@/lib/sample";
import { providerStatus } from "@/server/ai/provider";

const I = (d: string) => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const FEATURES: [string, string, string][] = [
  ["M4 5h16M4 12h16M4 19h10", "Evidence before writing", "Every exam, interro, TD and TP question is read and counted first. Weights and priorities come from your papers, with the denominator shown."],
  ["M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11", "A real book, not a summary", "Chapters that define every symbol, show every step and need no “as seen in class”. Priority changes the exam apparatus, never whether a concept is explained."],
  ["M4 20V10M10 20V4M16 20v-7M22 20H2", "Honest provenance", "Questions from your files, generated practice and solutions written for the guide are labelled differently, everywhere. Nothing generated is passed off as your teacher’s."],
  ["M3 12h4l3-8 4 16 3-8h4", "Practice that looks like your exam", "20+ new problems per chapter, six mock interros and ten mock exams modelled on yours, with marking schemes and a coverage check."],
  ["M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18", "Yours to shape", "Five sizes from Detailed to Night Before. English, French or Arabic, even together. Parts you can reorder. A live preview for every setting."],
  ["M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z", "Verified, and honest about gaps", "Every guide ships a verification report: counts, citations, anchors, recomputed arithmetic. What could not be checked says so."],
];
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

export function Features() {
  return (
    <section className="sec" id="features" aria-labelledby="feat-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">What you get</p><h2 id="feat-h">Everything a study book needs, from your own course.</h2><p>Built around how exams actually work: what is tested, how it is asked, and how much of it you can already do.</p></div>
        <div className="cards">
          {FEATURES.map(([d, t, p]) => <article key={t} className="mcard reveal">{I(d)}<h3>{t}</h3><p>{p}</p></article>)}
        </div>
      </div>
    </section>
  );
}

export function Inside() {
  const prefs = applyPrefsPatch(DEFAULT_PREFS, { visual: { theme: "dark" } });
  const sample = renderSection(previewSection(prefs), { prefs, sources: { F1: { label: "F1 · sample-course.pdf" } } });
  return (
    <section className="sec sec-alt" id="inside" aria-labelledby="in-h">
      <div className="sec-in inside">
        <div className="reveal">
          <p className="eyebrow-light">Inside a guide</p>
          <h2 id="in-h" style={{ font: "700 clamp(1.9rem,4vw,3rem)/1.02 var(--sans)", letterSpacing: "-0.04em", margin: "0 0 1rem" }}>A book you can study from alone.</h2>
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
          <div className="inside-frame" style={{ background: "#0f1114" }}>
            <div className="inside-bar" aria-hidden="true"><i /><i /><i /></div>
            <div className="guide mk-guide" style={{ background: "var(--g-bg)" }} tabIndex={0} role="region" aria-label="Sample guide excerpt" dangerouslySetInnerHTML={{ __html: sample.html }} />
          </div>
          <p className="film-fine" style={{ marginTop: "0.7rem" }}>Sample content written for this page. It is not from anyone&apos;s course.</p>
        </div>
      </div>
    </section>
  );
}

export function Pricing() {
  const st = providerStatus();
  return (
    <section className="sec" id="pricing" aria-labelledby="pr-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">Pricing and usage, plainly</p><h2 id="pr-h">What costs money, and what does not.</h2><p>No payment flow exists yet, and nothing here is called free unless it is.</p></div>
        <div className="price">
          <article className="mcard reveal"><h3>Always available</h3><p>Upload, inventory, duplicate detection, the coverage table and the full evidence analysis run on rules, not on a paid model. So does the dated study plan.</p></article>
          <article className="mcard reveal"><h3>Needs a model</h3><p>Chapters, solutions, drills and mock papers are written by a language model. That has a real cost per guide, shown as a token estimate before you start.</p></article>
          <article className="mcard reveal">
            <h3>Bring your own key</h3>
            <p>Use your own account with any of these. Usage and limits are then yours, and free tiers can be slow or tightly limited.</p>
            <div className="chips">{AI_CATALOG.map((c) => <span key={c.id} className={`chip${c.tier === "free-tier" ? " chip-free" : ""}`}>{c.label}</span>)}</div>
          </article>
          <article className="mcard reveal"><h3>This instance right now</h3><p><strong>{st.label}.</strong> {st.note}</p></article>
        </div>
      </div>
    </section>
  );
}

export function Trust() {
  return (
    <section className="sec sec-alt" id="trust" aria-labelledby="tr-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">Trust</p><h2 id="tr-h">Your files are yours.</h2></div>
        <ul className="trust reveal">
          <li>Uploads are stored privately, per account, and served only to you.</li>
          <li>Originals are kept unmodified until you delete them; deletion removes them from storage immediately.</li>
          <li>Nothing you upload is used to train shared models.</li>
          <li>With a hosted model, the text of your files is sent to that provider to write your guide. The app always shows which one is active.</li>
          <li>You can export everything we hold about you as a file, at any time.</li>
          <li>A guide is a study aid. It cannot promise a mark, and low-priority topics can still be examined.</li>
        </ul>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section className="sec" id="faq" aria-labelledby="fq-h">
      <div className="sec-in">
        <div className="sec-head reveal"><p className="eyebrow-light">Questions</p><h2 id="fq-h">Straight answers.</h2></div>
        <div className="faq reveal">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </div>
    </section>
  );
}

export function FinalCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="sec sec-alt final" aria-labelledby="fc-h">
      <div className="sec-in">
        <div className="sec-head reveal" style={{ marginInline: "auto" }}><h2 id="fc-h">Start with the module that worries you most.</h2><p>Creating an account is free. Written content depends on the model you connect.</p></div>
        <div className="film-cta reveal">
          <Link className="btn btn-accent btn-lg" href={signedIn ? "/app" : "/signup"}>{signedIn ? "Open your workspace" : "Create a free account"}</Link>
          <Link className="btn btn-ghost-light btn-lg" href="/sample">Read a sample guide</Link>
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
        <div><h4>Product</h4><ul><li><a href="#features">Features</a></li><li><a href="#inside">Inside a guide</a></li><li><a href="#pricing">Pricing</a></li><li><Link href="/sample">Sample guide</Link></li></ul></div>
        <div><h4>Trust</h4><ul><li><a href="#trust">Your files</a></li><li><a href="#faq">FAQ</a></li></ul></div>
        <div><h4>Account</h4><ul>{signedIn ? <li><Link href="/app">Workspace</Link></li> : <><li><Link href="/login">Sign in</Link></li><li><Link href="/signup">Create account</Link></li></>}</ul></div>
      </div>
      <p className="mf-note">Study Grid is a study aid and cannot promise a mark. Billing is not implemented.</p>
    </footer>
  );
}
