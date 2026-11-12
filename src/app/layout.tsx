import type { Metadata, Viewport } from "next";
import { currentUser } from "@/server/auth";
import { getUserPrefs } from "@/server/repo";
import { Bricolage_Grotesque, Instrument_Sans, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], variable: "--f-display", display: "swap", axes: ["opsz", "wdth"] });
const body = Instrument_Sans({ subsets: ["latin", "latin-ext"], variable: "--f-body", display: "swap" });
const accent = Instrument_Serif({ subsets: ["latin", "latin-ext"], weight: "400", style: ["normal", "italic"], variable: "--f-accent", display: "swap" });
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
    <html lang="en" className={`${display.variable} ${body.variable} ${accent.variable} ${mono.variable}`} data-theme={theme} data-motion={motion} suppressHydrationWarning>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
