import { PrefsEditor } from "@/components/PrefsEditor";
import { DeleteAccountForm, ProfileForm } from "@/components/SettingsForms";
import { AiProviders } from "@/components/AiProviders";
import { providerStatus, providerStatusFor } from "@/server/ai/provider";
import { getUserAi } from "@/server/ai/user-keys";
import { requireUser } from "@/server/auth";
import { config } from "@/server/config";
import { getUserPrefs, userStorageUsed } from "@/server/repo";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await requireUser();
  const { prefs, revision, notes } = await getUserPrefs(user.id);
  const st = await providerStatusFor(user.id);
  const operator = providerStatus();
  const ai = await getUserAi(user.id);
  const used = await userStorageUsed(user.id);
  return (
    <main id="main" className="wrap page">
      <p className="eyebrow">Settings</p>
      <h1>Guide and reading preferences</h1>
      <p className="muted">These are your account defaults. They sync across your devices and each project can override them. Each option says whether it changes the next guide you generate, how guides are displayed, or only your reading experience.</p>
      {notes.map((n) => <p key={n} className="note">{n}</p>)}
      <PrefsEditor initial={prefs} revision={revision} mode="account" />

      <h2 id="ai" style={{ marginTop: "3rem" }}>AI model</h2>
      <p className="muted" style={{ maxWidth: "46rem" }}>Written chapters, solutions, drills and mock papers come from a language model. Use the instance default if it has one, or bring your own key. Claude and the free-tier providers below are used the same way: the same pipeline, the same checks, the same labels on generated content. Your key is used only for your own projects.</p>
      <p className="note note-warn small" style={{ maxWidth: "46rem" }}><strong>Before you upload course material:</strong> with your own key, your documents are sent to that provider under <em>your</em> account terms. Free tiers often have small rate limits and may allow the provider to use your content to improve its products. Study Grid never uses it to train anything.</p>
      <AiProviders saved={ai.keys.map((k) => ({ provider: k.provider, hint: k.hint, model: k.model }))} active={ai.active} operatorLabel={`${operator.label}${operator.model ? ` · ${operator.model}` : ""}. ${operator.note}`} operatorConfigured={operator.configured} />

      <h2 style={{ marginTop: "3rem" }}>Academic context</h2>
      <p className="muted small">Optional. Used for the study plan and the level of explanations. Nothing else about you is collected or inferred.</p>
      <ProfileForm name={user.name} profile={user.profile} />

      <h2 style={{ marginTop: "3rem" }}>Your data</h2>
      <div className="grid2">
        <div className="card">
          <h3>Storage and model</h3>
          <p className="small">Using {(used / 1048576).toFixed(1)} MB of {Math.round(config.userQuotaBytes / 1048576)} MB.</p>
          <p className="small muted">Model provider on this instance: {st.label}{st.model ? ` (${st.model})` : ""}. {st.note}</p>
          <p className="small muted">Billing is not implemented in this version of Study Grid. There is no payment flow and no plan to buy.</p>
        </div>
        <div className="card">
          <h3>Ownership, retention and export</h3>
          <p className="small muted">Your uploads and guides belong to you and are visible only to your account. Originals are stored unmodified until you delete the file, the project or your account; deletion removes them from storage at once. Nothing you upload is used to train shared models.</p>
          <a className="btn" href="/api/account/export">Download my data (JSON)</a>
          <p className="hint">Includes projects, inventory, analyses, guides, attempts and usage. Original files download individually from each project&apos;s inventory.</p>
        </div>
      </div>
      <div style={{ marginTop: "1rem" }}><DeleteAccountForm email={user.email} /></div>
    </main>
  );
}
