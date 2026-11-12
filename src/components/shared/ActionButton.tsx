"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { FormState } from "@/app/actions";

/** Button bound to a server action that reports its result inline. */
export function ActionButton({ action, children, className = "btn btn-primary", confirmText, disabled, onDone, reload }: { action: () => Promise<FormState | void>; children: React.ReactNode; className?: string; confirmText?: string; disabled?: boolean; onDone?: string; reload?: boolean }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});
  const router = useRouter();
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: "0.4rem" }}>
      <button
        type="button"
        className={className}
        disabled={pending || disabled}
        onClick={() => {
          if (confirmText && !confirm(confirmText)) return;
          start(async () => {
            const res = (await action()) ?? {};
            setState(res);
            if (reload && !res.error) return window.location.reload();
            if (res.ok && onDone) router.push(onDone);
            else router.refresh();
          });
        }}
      >
        {pending ? "Working…" : children}
      </button>
      {state.error && <span className="small" role="alert" style={{ color: "var(--bad)", maxWidth: "24rem" }}>{state.error}</span>}
      {state.ok && <span className="small" role="status" style={{ color: "var(--ok)" }}>{state.ok}</span>}
    </span>
  );
}
