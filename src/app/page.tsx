import "@/components/marketing/landing.css";
import { FilmExperience } from "@/components/film/FilmExperience";
import { Fallback } from "@/components/marketing/Fallback";
import { Header } from "@/components/marketing/Header";
import { HeadScript } from "@/components/marketing/HeadScript";
import { Fx, Reveal } from "@/components/marketing/Reveal";
import { Facts, Faq, Marquee, Features, FinalCta, Footer, Inside, Pricing, Trust } from "@/components/marketing/Sections";
import { currentUser } from "@/server/auth";

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const signedIn = !!(await currentUser());
  const deleted = !!(await searchParams).deleted;
  return (
    <div className="mk" data-theme="dark">
      <HeadScript />
      <Header signedIn={signedIn} />
      <main id="main">
        {deleted && <p className="note note-ok" role="status" style={{ position: "relative", zIndex: 70, margin: "5rem auto 0", maxWidth: "40rem" }}>Your account and all of its data have been deleted.</p>}
        <FilmExperience signedIn={signedIn} />
        <Fallback signedIn={signedIn} />
        <div className="film-after">
          <Facts />
          <Marquee />
          <Features />
          <Inside />
          <Pricing />
          <Trust />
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
