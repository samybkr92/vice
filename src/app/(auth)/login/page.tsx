import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions";
import { AuthForm } from "@/components/shared/AuthForm";
import { Brand } from "@/components/shared/Brand";
import { currentUser } from "@/server/auth";

export const metadata = { title: "Sign in" };

export default async function Page() {
  if (await currentUser()) redirect("/app");
  return (
    <main id="main" className="auth-main">
      <p className="auth-brand-m"><Brand /></p>
      <h1>Sign in</h1>
      <p className="muted">Pick up where you left off.</p>
      <AuthForm mode="login" action={loginAction} />
    </main>
  );
}
