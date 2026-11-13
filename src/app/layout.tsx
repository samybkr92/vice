import type { Metadata, Viewport } from "next";
import { currentUser } from "@/server/auth";
import { getUserPrefs } from "@/server/repo";
import { Abril_Fatface, Anton, Bricolage_Grotesque, Bungee, Caveat, Courier_Prime, Instrument_Sans, Instrument_Serif, JetBrains_Mono, Permanent_Marker, Space_Grotesk, Special_Elite } from "next/font/google";
import "./globals.css";
import "./scrapbook.css";

const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], variable: "--f-display", display: "swap", axes: ["opsz", "wdth"] });
const body = Instrument_Sans({ subsets: ["latin", "latin-ext"], variable: "--f-body", display: "swap" });
const accent = Instrument_Serif({ subsets: ["latin", "latin-ext"], weight: "400", style: ["normal", "italic"], variable: "--f-accent", display: "swap" });
const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: ["600", "700"], variable: "--f-hand", display: "swap" });
const poster = Anton({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--f-poster", display: "swap" });
const marker = Permanent_Marker({ subsets: ["latin"], weight: "400", variable: "--f-marker", display: "swap" });
const typewriter = Special_Elite({ subsets: ["latin"], weight: "400", variable: "--f-type", display: "swap" });
const cutA = Abril_Fatface({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--f-cut-a", display: "swap" });
const cutB = Bungee({ subsets: ["latin", "latin-ext"], weight: "400", variable: "--f-cut-b", display: "swap" });
const typeBody = Courier_Prime({ subsets: ["latin", "latin-ext"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--f-typebody", display: "swap" });
const ui = Space_Grotesk({ subsets: ["latin", "latin-ext"], weight: ["500", "600", "700"], variable: "--f-ui", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--f-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Study Grid — a study book built from your own course files", template: "%s · Study Grid" },
  description: "Upload your lectures, TDs and past papers. Study Grid reads every question, shows what is actually examined, and builds a complete study book with practice.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const prefs = user ? (await getUserPrefs(user.id)).prefs : null;
  const theme = prefs && prefs.visual.theme !== "system" ? prefs.visual.theme : undefined;
  const motion = prefs?.reading.reducedMotion === "on" ? "off" : undefined;
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${accent.variable} ${mono.variable} ${hand.variable} ${poster.variable} ${marker.variable} ${typewriter.variable} ${cutA.variable} ${cutB.variable} ${typeBody.variable} ${ui.variable}`} data-theme={theme} data-motion={motion} suppressHydrationWarning>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
