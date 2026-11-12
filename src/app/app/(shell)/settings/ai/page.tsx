import { AiProviders } from "@/components/settings/AiProviders";
import { providerStatus } from "@/server/ai/provider";
import { getUserAi } from "@/server/ai/user-keys";
import { requireUser } from "@/server/auth";

export const metadata = { title: "AI model" };

export default async function AiModel() {
  const user = await requireUser();
  const operator = providerStatus();
  const ai = await getUserAi(user.id);
  return (
    <>
      <p className="muted" style={{ maxWidth: "46rem" }}>Written chapters, solutions, drills and mock papers come from a language model. Use the instance default if it has one, or bring your own key. Claude and the free-tier providers below are used the same way: the same pipeline, the same checks, the same labels on generated content. Your key is used only for your own projects.</p>
      <p className="note note-warn small" style={{ maxWidth: "46rem" }}><strong>Before you upload course material:</strong> with your own key, your documents are sent to that provider under <em>your</em> account terms. Free tiers often have small rate limits and may allow the provider to use your content to improve its products. Study Grid never uses it to train anything.</p>
      <AiProviders saved={ai.keys.map((k) => ({ provider: k.provider, hint: k.hint, model: k.model }))} active={ai.active} operatorLabel={`${operator.label}${operator.model ? ` · ${operator.model}` : ""}. ${operator.note}`} operatorConfigured={operator.configured} />
    </>
  );
}
