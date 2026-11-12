import "server-only";
import { notFound } from "next/navigation";
import type { Prefs } from "@/lib/prefs";
import { requireUser } from "./auth";
import { sourceRefs } from "./export";
import { NotFound, getGuide, getModule, getUserPrefs } from "./repo";

/**
 * A guide keeps the settings it was generated with (content, language, counts). How it LOOKS in
 * the app follows the reader's current display preferences, so changing the theme never requires
 * regenerating. Exports use the stored snapshot unchanged.
 */
export async function loadGuide(id: string) {
  const user = await requireUser();
  try {
    const guide = await getGuide(user.id, id);
    const module = await getModule(user.id, guide.moduleId);
    const mine = await getUserPrefs(user.id);
    const prefs: Prefs = {
      ...guide.settings,
      visual: mine.prefs.visual,
      reading: mine.prefs.reading,
      organization: mine.prefs.organization,
      assessment: { ...guide.settings.assessment, hints: mine.prefs.assessment.hints, showMarkingScheme: mine.prefs.assessment.showMarkingScheme, answerReveal: mine.prefs.assessment.answerReveal, timed: mine.prefs.assessment.timed, gradingStrictness: mine.prefs.assessment.gradingStrictness },
      sections: { ...guide.settings.sections, enabled: { ...guide.settings.sections.enabled, diagrams: guide.settings.sections.enabled.diagrams } },
    };
    return { user, guide, module, prefs, userPrefs: mine, sources: sourceRefs(guide, true) };
  } catch (e) {
    if (e instanceof NotFound) notFound();
    throw e;
  }
}
