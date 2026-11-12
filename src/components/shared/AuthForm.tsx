"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/app/actions";

export function AuthForm({ mode, action }: { mode: "login" | "signup"; action: (s: FormState, fd: FormData) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const signup = mode === "signup";
  return (
    <form action={formAction} className="card stack" noValidate>
      {state.error && (
        <p className="note note-bad" role="alert">
          {state.error}
        </p>
      )}
      {signup && (
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" name="name" type="text" autoComplete="name" maxLength={80} />
        </div>
      )}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 10 : undefined} aria-describedby={signup ? "pw-hint" : undefined} />
        {signup && (
          <p id="pw-hint" className="hint">
            At least 10 characters.
          </p>
        )}
      </div>
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "One moment…" : signup ? "Create account" : "Sign in"}
      </button>
      <p className="small muted">
        {signup ? (
          <>
            Already have an account? <Link href="/login">Sign in</Link>
          </>
        ) : (
          <>
            New here? <Link href="/signup">Create an account</Link>
          </>
        )}
      </p>
    </form>
  );
}
