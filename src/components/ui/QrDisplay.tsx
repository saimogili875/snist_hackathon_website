"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";

export function QrDisplay({
  teamId,
  purpose,
  label,
  unlocked = true,
  lockedMessage = "Unlocks after server-verified payment.",
}: {
  teamId: string;
  purpose: "registration" | "food";
  label: string;
  unlocked?: boolean;
  lockedMessage?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    fetch(`/api/teams/${teamId}/qr/${purpose}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
          throw new Error(j.error?.message ?? "QR unavailable.");
        }
        return (await res.json()) as { dataUrl: string };
      })
      .then((json) => {
        if (active) setDataUrl(json.dataUrl);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "QR unavailable.");
      });
    return () => {
      active = false;
    };
  }, [teamId, purpose, unlocked]);

  if (!unlocked) {
    return (
      <div className="flex flex-col items-center justify-center rounded-sm border border-[var(--border-subtle)] bg-black p-6 text-center">
        <Lock className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
        <p className="mt-2 text-sm text-[var(--text-secondary)]">{lockedMessage}</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-sm text-[var(--maroon-text)]">{error}</p>;
  }

  if (!dataUrl) {
    return <p className="text-sm text-[var(--text-muted)]">Generating opaque QR...</p>;
  }

  return (
    <div className="inline-flex flex-col items-center rounded-sm border border-[var(--border-gold)] bg-black p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dataUrl} alt={label} width={220} height={220} className="rounded-sm bg-[#F2EDE1] p-2" />
      <p className="mt-2.5 text-center text-xs text-[var(--text-muted)]">
        Opaque signed token only &mdash; zero personal data inside QR.
      </p>
    </div>
  );
}
