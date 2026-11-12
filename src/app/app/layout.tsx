import { redirect } from "next/navigation";
import { ApplyTheme } from "@/components/shared/ApplyTheme";
import { requireUser } from "@/server/auth";
import { getUserPrefs } from "@/server/repo";

export const dynamic = "force-dynamic";

/** Auth, onboarding gate and theme for everything under /app. The visual shell lives in the route groups. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!user.onboarded) redirect("/onboarding");
  const { prefs } = await getUserPrefs(user.id);
  return (
    <>
      <ApplyTheme theme={prefs.visual.theme} motionOff={prefs.reading.reducedMotion === "on"} />
      {children}
    </>
  );
}
