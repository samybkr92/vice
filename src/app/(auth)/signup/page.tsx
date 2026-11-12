import { redirect } from "next/navigation";
import { signupAction } from "@/app/actions";
import { AuthForm } from "@/components/shared/AuthForm";
import { Brand } from "@/components/shared/Brand";
import { currentUser } from "@/server/auth";

export const metadata = { title: "Create your account" };

export default async function Page() {
  if (await currentUser()) redirect("/app");
  return (
    <main id="main" className="wrap narrow page" style={{ maxWidth: "26rem" }}>
      <p style={{ marginBottom: "2rem" }}><Brand /></p>
      <h1>Create your account</h1>
      <p className="muted">Your uploads and guides are private to your account. You can export or delete everything at any time.</p>
      <AuthForm mode="signup" action={signupAction} />
    </main>
  );
}
