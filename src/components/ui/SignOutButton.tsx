"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

export function SignOutButton() {
  const router = useRouter();

  async function handleLogout() {
    await apiPostJson("/api/auth/logout", {}).catch(() => undefined);
    router.push("/auth/login");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
    >
      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
      Sign Out
    </button>
  );
}
