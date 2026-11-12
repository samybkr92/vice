"use client";

import { useEffect, useState } from "react";

export const GUEST_PREFS_KEY = "sg:prefs";

/** After signup, move preferences a guest saved in this browser onto the account, once. */
export function GuestPrefsMigrator() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(GUEST_PREFS_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    let prefs: unknown;
    try {
      prefs = JSON.parse(raw);
    } catch {
      localStorage.removeItem(GUEST_PREFS_KEY);
      return;
    }
    // baseRevision 0: only applies if the account has no saved preferences yet, so it can never overwrite them.
    fetch("/api/preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefs, baseRevision: 0 }) })
      .then((r) => {
        if (r.ok || r.status === 409) localStorage.removeItem(GUEST_PREFS_KEY);
        if (r.ok) setDone(true);
      })
      .catch(() => {});
  }, []);
  return done ? (
    <p className="note note-ok" role="status">
      The reading preferences you chose before signing up are now saved to your account.
    </p>
  ) : null;
}
