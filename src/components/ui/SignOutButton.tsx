"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      let res = await apiPostJson("/api/auth/logout", {});
      if (res.status === 403) {
        // Retry once if the cached CSRF token rotated after login.
        res = await apiPostJson("/api/auth/logout", {});
      }
      if (!res.ok) {
        return;
      }
      window.location.assign("/auth/login");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleLogout()}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--gold)] hover:text-[var(--gold-bright)] disabled:opacity-50"
    >
      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
      {busy ? "Signing out..." : "Sign Out"}
    </button>
  );
}
