import type { Metadata, Viewport } from "next";
import { currentUser } from "@/server/auth";
import { getUserPrefs } from "@/server/repo";
import "./globals.css";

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
    <html lang="en" data-theme={theme} data-motion={motion} suppressHydrationWarning>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
