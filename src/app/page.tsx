import Link from "next/link";
import { Brand } from "@/components/Brand";
import { CinematicMedia, ScrollMotion } from "@/components/Motion";
import { guideCss, themeCss } from "@/lib/guide-css";
import { DEFAULT_PREFS } from "@/lib/prefs";
import { renderSection } from "@/lib/render";
import { previewSection } from "@/lib/sample";
import { currentUser } from "@/server/auth";
import { providerStatus } from "@/server/ai/provider";

const STEPS = [
  { n: "01", t: "Drop in everything", h: "Every file is opened, not guessed from its name.", p: "Lectures, slides, TDs, TPs, interros, past exams, corrections. Study Grid reads each one, works out what it is, finds the year and series, and sets aside duplicates and unreadable scans with the reason. Your originals are never modified." },
  { n: "02", t: "Check the inventory", h: "You approve what gets used.", p: "A coverage table shows, per module, what you have and what is missing: exam years, corrections, course chapters. Fix any classification. Nothing is analysed until it looks right to you." },
  { n: "03", t: "See the evidence", h: "Every exam, interro and TD question is read in full.", p: "Not a sample. Each question is counted, matched to a chapter and typed by format. You get topic weights with their denominators, how questions are framed, and a priority matrix: Must-Master, High Probability, Low Yield. If there are no past papers, the priorities say “unvalidated”." },
  { n: "04", t: "Shape the guide", h: "Detailed, Normal, Medium, Short, or the night before.", p: "Choose language (English, French, Arabic, or two together), presentation style, which parts to build, how many mock papers, and how it looks. Every setting shows a live preview and is stored with the guide it produced." },
  { n: "05", t: "Study from a real book", h: "Chapters that teach, then practice that looks like your exam.", p: "Self-sufficient chapters with a drill bank each, your real TDs and papers with full solutions, generated mock interros and exams, tips and a study plan from your exam date. Anything generated is labelled as generated. Anything unverified says so." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const user = await currentUser();
  const st = providerStatus();
  const sample = renderSection(previewSection(DEFAULT_PREFS), { prefs: DEFAULT_PREFS, sources: { F1: { label: "F1 · sample-course.pdf" } } });
  const cta = user ? "/app" : "/signup";
  return (
    <div className="mk">
      <ScrollMotion />
      <header className="topbar">
        <div className="wrap">
          <Brand />
          <nav className="nav" aria-label="Main">
            <a href="#how">How it works</a>
            <Link href="/sample">Sample guide</Link>
            <a href="#pricing">Pricing</a>
            {user ? <Link className="btn btn-sm btn-primary" href="/app">Open workspace</Link> : <><Link href="/login">Sign in</Link><Link className="btn btn-sm btn-primary" href="/signup">Get started</Link></>}
          </nav>
        </div>
      </header>

      <main id="main">
        {(await searchParams).deleted && <div className="wrap"><p className="note note-ok" role="status" style={{ marginTop: "1rem" }}>Your account and all of its data have been deleted.</p></div>}
        <section className="hero">
          <div className="wrap hero-grid">
            <div>
              <p className="eyebrow rise">Study Grid</p>
              <h1 className="rise d1">Your exam is already in your <em>past papers.</em></h1>
              <p className="lede rise d2">Upload your course, TDs and old exams. Study Grid reads every question, shows you what is actually examined, and builds a complete study book with practice that looks like the real thing.</p>
              <div className="row rise d3" style={{ marginTop: "1.6rem" }}>
                <Link className="btn btn-accent" href={cta} style={{ minHeight: "3rem", padding: "0.6rem 1.3rem", fontSize: "1rem" }}>{user ? "Open your workspace" : "Start with one module"}</Link>
                <Link className="btn" href="/sample" style={{ minHeight: "3rem" }}>Read a sample guide</Link>
              </div>
              <p className="small muted rise d3" style={{ marginTop: "0.9rem" }}>No card. Your files stay private to your account and are never used to train shared models.</p>
            </div>
            <CinematicMedia width={1200} height={990} label="Study Grid turning course files into a priority matrix">
              <div className="stage parallax" role="img" aria-label="Illustration: two uploaded papers behind a priority matrix that ranks three chapters by how often they are examined.">
                <div className="sheet sheet-1" aria-hidden="true"><h4>Examen · 2023</h4><div className="ln" /><div className="ln s" /><div className="ln a" /><div className="ln" /><div className="ln s" /><div className="ln" /></div>
                <div className="sheet sheet-2" aria-hidden="true"><h4>TD 3 · Graphes</h4><div className="ln s" /><div className="ln" /><div className="ln" /><div className="ln a" /><div className="ln s" /></div>
                <div className="sheet sheet-3" aria-hidden="true">
                  <h4>Priority matrix · illustration</h4>
                  {[["Chapter A", 86, "Must-Master"], ["Chapter B", 52, "High Probability"], ["Chapter C", 18, "Low Yield"]].map(([l, w, p]) => (
                    <div key={l as string} style={{ display: "grid", gridTemplateColumns: "5.2rem 1fr", gap: "0.6rem", alignItems: "center", margin: "0.55rem 0" }}>
                      <span style={{ fontWeight: 700 }}>{l}</span>
                      <span><span className="bar"><span style={{ width: `${w}%` }} /></span><span className="mono muted" style={{ fontSize: "0.58rem" }}>{p}</span></span>
                    </div>
                  ))}
                </div>
              </div>
            </CinematicMedia>
          </div>
        </section>

        <section className="band" aria-label="What a full guide contains">
          <div className="wrap">
            <div><strong>100%</strong><span>of supplied exam, interro, TD and TP questions read. No sampling.</span></div>
            <div><strong>20+</strong><span>new problems per chapter, each with a worked solution.</span></div>
            <div><strong>6 + 10</strong><span>mock interros and mock exams, modelled on your real ones.</span></div>
            <div style={{ borderRight: 0 }}><strong>0</strong><span>invented sources. Missing evidence is labelled, not filled in.</span></div>
          </div>
        </section>

        <section className="section" id="how" aria-labelledby="how-h">
          <div className="wrap story">
            <div className="story-rail">
              <p className="eyebrow">How it works</p>
              <h2 id="how-h">Evidence first. Then the book.</h2>
              <ol className="rail-list" aria-hidden="true">{STEPS.map((s) => <li key={s.n}><span className="n">{s.n}</span>{s.t}</li>)}</ol>
            </div>
            <div>
              {STEPS.map((s, i) => (
                <article key={s.n} className="story-step">
                  <p className="eyebrow">{s.n} · {s.t}</p>
                  <h3>{s.h}</h3>
                  <p className="lede" style={{ fontSize: "1.05rem" }}>{s.p}</p>
                  {i === 1 && (
                    <div className="viz" aria-hidden="true">
                      {[["exam-2022.pdf", "Exam", "pill-ok"], ["TD2_v2.pdf", "Duplicate of TD2.pdf", "pill-warn"], ["scan0041.jpg", "Unreadable · needs OCR", "pill-bad"]].map(([f, k, c]) => <div key={f} className="row spread" style={{ padding: "0.3rem 0", borderBottom: "1px solid var(--line)" }}><span className="mono" style={{ textTransform: "none", letterSpacing: 0 }}>{f}</span><span className={`pill ${c}`}>{k}</span></div>)}
                      <p className="hint">Illustration of the inventory.</p>
                    </div>
                  )}
                  {i === 2 && (
                    <div className="viz" aria-hidden="true">
                      {[["Chapter A", 46, "23 of 50"], ["Chapter B", 34, "17 of 50"], ["Chapter C", 20, "10 of 50"]].map(([l, w, d]) => <div key={l as string} className="rowline"><span>{l}</span><span className="bar"><span style={{ width: `${w}%` }} /></span><span className="mono" style={{ fontSize: "0.62rem" }}>{d}</span></div>)}
                      <p className="hint">Illustration. Real weights always show their denominator and the questions behind them.</p>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section" style={{ background: "var(--surface)", borderBlock: "1px solid var(--line)" }} aria-labelledby="sample-h">
          <div className="wrap grid2" style={{ alignItems: "start", gap: "2.5rem" }}>
            <div className="reveal">
              <p className="eyebrow">Inside a guide</p>
              <h2 id="sample-h">A book you can study from alone.</h2>
              <p className="lede">Notation is defined before it is used. Formulas come with where they come from. Diagrams carry a text description. Answers stay folded until you want them. Arabic renders right-to-left with formulas kept left-to-right.</p>
              <ul className="lede" style={{ fontSize: "1rem", paddingLeft: "1.1rem" }}>
                <li><strong>From your files</strong> and <strong>Generated</strong> labels on every question.</li>
                <li>Source citations down to the file and page.</li>
                <li>A verification report: what was checked, what failed, what could not be checked.</li>
              </ul>
              <Link className="btn btn-primary" href="/sample">Open the full sample</Link>
            </div>
            <div className="reveal">
              <style>{themeCss(DEFAULT_PREFS, ".sample-pv") + guideCss}</style>
              <div className="guide sample-pv" style={{ background: "var(--g-bg)", border: "1px solid var(--line)", borderRadius: 8, padding: "1.4rem", maxHeight: "34rem", overflow: "auto", boxShadow: "var(--shadow)" }} tabIndex={0} role="region" aria-label="Sample guide excerpt" dangerouslySetInnerHTML={{ __html: sample.html }} />
              <p className="hint">Sample content written for this page. It is not from anyone&apos;s course.</p>
            </div>
          </div>
        </section>

        <section className="section" aria-labelledby="custom-h">
          <div className="wrap">
            <p className="eyebrow reveal">Yours to shape</p>
            <h2 id="custom-h" className="reveal">Five sizes. Three languages. Your layout.</h2>
            <div className="grid3" style={{ marginTop: "2rem" }}>
              {[
                ["Guide size", "Detailed, Normal, Medium, Short, or Night Before the Exam. Compressed modes say exactly what they leave out and can be regenerated in full."],
                ["Language", "English, French or Arabic, alone or paired. Your course’s own technical terms stay next to the translation so exam wording is familiar."],
                ["Assessment", "Mock counts, difficulty, timed or untimed practice, hints, marking schemes, and how answers are revealed."],
                ["Look and feel", "Light, dark, palettes or your own colours (checked for contrast), typeface, size, spacing, width and a print theme."],
                ["Structure", "Turn parts on or off and reorder them. You are warned when a choice makes the guide less complete."],
                ["Reading", "Bookmarks, notes, progress, completed exercises, focus mode, keyboard navigation, reduced motion."],
              ].map(([t, d]) => <div key={t} className="card reveal"><h3>{t}</h3><p className="small muted" style={{ margin: 0 }}>{d}</p></div>)}
            </div>
          </div>
        </section>

        <section className="section" id="pricing" style={{ background: "var(--surface)", borderBlock: "1px solid var(--line)" }} aria-labelledby="price-h">
          <div className="wrap">
            <p className="eyebrow reveal">Pricing and usage, plainly</p>
            <h2 id="price-h" className="reveal">What costs money, and what does not.</h2>
            <div className="price" style={{ marginTop: "2rem" }}>
              <div className="card reveal"><h3>Always available</h3><p className="small muted">Upload, inventory, duplicate detection, coverage table and the full evidence analysis run on rules, not on a paid model. So does the study plan.</p></div>
              <div className="card reveal"><h3>Needs a model</h3><p className="small muted">Written chapters, solutions, drill banks and mock papers are produced by a language model. That has a real cost per guide, shown as a token estimate before you start. It is not free and we do not call it free.</p></div>
              <div className="card reveal">
                <h3>This instance right now</h3>
                <p className="small"><span className={`pill ${st.configured && st.id !== "fixture" ? "pill-ok" : "pill-warn"}`}>{st.label}</span></p>
                <p className="small muted">{st.note}</p>
                <p className="small muted">You can also bring your own key (Claude, Gemini, Kimi, Groq, Mistral, DeepSeek, OpenRouter) in Settings. Usage and limits are then on your account, and free tiers can be slow or tightly limited.</p>
                <p className="small muted" style={{ marginBottom: 0 }}>There are no paid plans and no payment flow yet. Billing is a later, separate phase.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="section" aria-labelledby="trust-h">
          <div className="wrap grid2" style={{ gap: "2.5rem" }}>
            <div className="reveal"><p className="eyebrow">Trust</p><h2 id="trust-h">Your files are yours.</h2></div>
            <ul className="reveal lede" style={{ fontSize: "1rem", paddingLeft: "1.1rem", margin: 0 }}>
              <li>Uploads are stored privately, per account, and served only to you.</li>
              <li>Originals are kept unmodified until you delete them. Deleting a file, a project or your account removes them from storage immediately.</li>
              <li>Nothing you upload is used to train shared models.</li>
              <li>When a hosted model is configured, the text of your files is sent to that provider to write your guide. The app tells you which provider is active.</li>
              <li>You can export everything we hold about you as a file, at any time.</li>
              <li>A guide is a study aid. It cannot promise a mark, and low-priority topics can still be examined.</li>
            </ul>
          </div>
        </section>

        <section className="section" style={{ paddingTop: 0 }}>
          <div className="wrap reveal" style={{ textAlign: "center" }}>
            <h2 style={{ margin: "0 auto 1rem" }}>Start with the module that worries you most.</h2>
            <Link className="btn btn-accent" href={cta} style={{ minHeight: "3rem", padding: "0.6rem 1.4rem", fontSize: "1rem" }}>{user ? "Open your workspace" : "Create a free account"}</Link>
            <p className="small muted" style={{ marginTop: "0.8rem" }}>Creating an account is free. Generating written content depends on the model configured for this instance.</p>
          </div>
        </section>
      </main>
      <footer className="foot"><div className="wrap row spread"><Brand /><span>Built from your own course material. Generated content is always labelled.</span></div></footer>
    </div>
  );
}
