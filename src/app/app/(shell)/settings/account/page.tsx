import { DeleteAccountForm, ProfileForm } from "@/components/settings/SettingsForms";
import { requireUser } from "@/server/auth";
import { config } from "@/server/config";
import { userStorageUsed } from "@/server/repo";

export const metadata = { title: "Account & data" };

export default async function Account() {
  const user = await requireUser();
  const used = await userStorageUsed(user.id);
  return (
    <div className="stack" style={{ maxWidth: "56rem" }}>
      <section aria-labelledby="ctx-h">
        <h2 id="ctx-h">Academic context</h2>
        <p className="muted small">Optional. Used for the study plan and the level of explanations. Nothing else about you is collected or inferred.</p>
        <ProfileForm name={user.name} profile={user.profile} />
      </section>
      <section aria-labelledby="data-h">
        <h2 id="data-h">Your data</h2>
        <div className="grid2">
          <div className="card">
            <h3>Storage</h3>
            <p className="small">Using {(used / 1048576).toFixed(1)} MB of {Math.round(config.userQuotaBytes / 1048576)} MB.</p>
            <p className="small muted">Billing is not implemented in this version of Study Grid. There is no payment flow and no plan to buy.</p>
          </div>
          <div className="card">
            <h3>Ownership, retention and export</h3>
            <p className="small muted">Your uploads and guides belong to you and are visible only to your account. Originals are stored unmodified until you delete the file, the project or your account; deletion removes them from storage at once. Nothing you upload is used to train shared models.</p>
            <a className="btn" href="/api/account/export">Download my data (JSON)</a>
            <p className="hint">Includes projects, inventory, analyses, guides, attempts and usage. Original files download individually from each project&apos;s inventory.</p>
          </div>
        </div>
      </section>
      <section aria-labelledby="del-h">
        <h2 id="del-h">Danger zone</h2>
        <DeleteAccountForm email={user.email} />
      </section>
    </div>
  );
}
