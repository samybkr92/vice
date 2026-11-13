import Link from "next/link";
import { CHAPTERS } from "@/components/film/shots";
import { Rich } from "@/components/shared/Rich";

/** The same story without WebGL: readable, fast, and what search engines and no-JS visitors see. */
export function Fallback({ signedIn }: { signedIn: boolean }) {
  const [hero, ...steps] = CHAPTERS;
  return (
    <div className="film-fallback-wrap">
      <section className="fb-hero" aria-labelledby="fb-h1">
        <div className="fb-in">
          <p className="eyebrow-light">Study Grid</p>
          <h1 id="fb-h1"><Rich text={hero.title[0]} /> <span className="fb-l2"><Rich text={hero.title[1]} /></span></h1>
          <p className="fb-lede">{hero.text}</p>
          <div className="film-cta" style={{ opacity: 1 }}>
            <Link className="btn btn-accent btn-lg" href={signedIn ? "/app" : "/signup"}>{signedIn ? "Open your workspace" : "Start with one module"}</Link>
            <Link className="btn btn-ghost-light btn-lg" href="/sample">Read a sample guide</Link>
          </div>
        </div>
      </section>
      <section className="fb-story" aria-label="How Study Grid works">
        <ol className="fb-steps" style={{ listStyle: "none", padding: 0 }}>
          {steps.filter((s) => s.id !== "start").map((s) => (
            <li key={s.id} className="fb-step">
              <p className="film-kicker"><b>{s.n}</b> {s.rail}</p>
              <h2><Rich text={s.title[0]} /> <Rich text={s.title[1]} seed={7} /></h2>
              <p>{s.text}</p>
              {s.fine && <p className="film-fine">{s.fine}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
