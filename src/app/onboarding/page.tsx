import { redirect } from "next/navigation";
import { onboardingAction } from "@/app/actions";
import { Brand } from "@/components/shared/Brand";
import { GuestPrefsMigrator } from "@/components/settings/GuestPrefsMigrator";
import { requireUser } from "@/server/auth";

export const metadata = { title: "Set up" };

export default async function Onboarding() {
  const user = await requireUser();
  if (user.onboarded) redirect("/app");
  return (
    <main id="main" className="wrap narrow page">
      <p style={{ marginBottom: "2rem" }}><Brand href="/app" /></p>
      <p className="eyebrow">Optional · 1 minute</p>
      <h1>A little context, {user.name.split(" ")[0]}</h1>
      <p className="muted">These answers shape the study plan and the level of the explanations. Every field is optional and you can change them later in Settings. We do not ask for, or infer, anything else about you.</p>
      <GuestPrefsMigrator />
      <form action={onboardingAction} className="card">
        <div className="grid2">
          <div className="field"><label htmlFor="institution">Institution</label><input id="institution" name="institution" type="text" maxLength={120} /></div>
          <div className="field"><label htmlFor="program">Programme</label><input id="program" name="program" type="text" maxLength={120} placeholder="e.g. Computer Science" /></div>
          <div className="field"><label htmlFor="level">Level / year</label><input id="level" name="level" type="text" maxLength={60} placeholder="e.g. L2, 2nd year" /></div>
          <div className="field"><label htmlFor="track">Degree track</label><input id="track" name="track" type="text" maxLength={60} placeholder="e.g. Licence, Master, Engineering" /></div>
          <div className="field"><label htmlFor="weeklyHours">Study hours available per week</label><input id="weeklyHours" name="weeklyHours" type="number" min={0} max={100} /><p className="hint">Used only to turn the study plan into hours.</p></div>
          <div className="field">
            <label htmlFor="familiarity">How familiar is this semester&apos;s material?</label>
            <select id="familiarity" name="familiarity" defaultValue="">
              <option value="">Prefer not to say</option><option value="new">Mostly new to me</option><option value="some">I have seen some of it</option><option value="review">Mostly revision</option>
            </select>
          </div>
        </div>
        <div className="row">
          <button className="btn btn-primary">Save and continue</button>
          <button className="btn btn-ghost" name="skip" value="1">Skip for now</button>
        </div>
      </form>
    </main>
  );
}
