import { PrefsEditor } from "@/components/settings/PrefsEditor";
import { requireUser } from "@/server/auth";
import { getUserPrefs } from "@/server/repo";

export const metadata = { title: "Guide defaults" };

export default async function GuideDefaults() {
  const user = await requireUser();
  const { prefs, revision, notes } = await getUserPrefs(user.id);
  return (
    <>
      <p className="muted" style={{ maxWidth: "46rem" }}>How much the guide says, which language, which parts, how it looks. Each option says whether it changes the next guide you generate, how guides are displayed, or only your reading experience.</p>
      {notes.map((n) => <p key={n} className="note">{n}</p>)}
      <PrefsEditor initial={prefs} revision={revision} mode="account" />
    </>
  );
}
