import "@/components/marketing/landing.css";
import { FilmExperience } from "@/components/film/FilmExperience";
import { Fallback } from "@/components/marketing/Fallback";
import { Header } from "@/components/marketing/Header";
import { HeadScript } from "@/components/marketing/HeadScript";
import { Fx, Reveal } from "@/components/marketing/Reveal";
import { Facts, Faq, Marquee, Features, FinalCta, Footer, Honest, Inside } from "@/components/marketing/Sections";
import { TryDemo } from "@/components/marketing/TryDemo";
import { currentUser } from "@/server/auth";

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const signedIn = !!(await currentUser());
  const deleted = !!(await searchParams).deleted;
  return (
    <div className="mk">
      <HeadScript />
      <Header signedIn={signedIn} />
      <main id="main">
        {deleted && <p className="note note-ok" role="status" style={{ position: "relative", zIndex: 70, margin: "5rem auto 0", maxWidth: "40rem" }}>Your account and all of its data have been deleted.</p>}
        <FilmExperience signedIn={signedIn} />
        <Fallback signedIn={signedIn} />
        <div className="film-after">
          <Facts />
          <Marquee />
          <TryDemo />
          <Features />
          <Inside />
          <Honest />
          <Faq />
          <FinalCta signedIn={signedIn} />
        </div>
      </main>
      <Footer signedIn={signedIn} />
      <Reveal />
      <Fx />
    </div>
  );
}
