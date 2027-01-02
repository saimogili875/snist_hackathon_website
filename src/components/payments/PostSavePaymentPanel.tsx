"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { UpiPaymentPanel } from "@/components/payments/UpiPaymentPanel";

export function PostSavePaymentPanel({
  team,
}: {
  team: {
    id: string;
    code: string;
    name: string;
    eventSlug: string;
    eventName: string;
    feePaise: number;
    currency: string;
    memberCount: number;
    status?: string;
    isFree?: boolean;
    confirmed?: boolean;
    whatsappCommunityUrl?: string | null;
  };
}) {
  const isFree = team.isFree === true || team.feePaise <= 0;
  const paid = team.confirmed === true || team.status === "PAID";

  return (
    <div
      className={`editorial-card rounded-sm border bg-[var(--bg-surface)] p-7 sm:p-9 ${
        paid ? "border-[var(--emerald)]" : "border-[var(--mustard)]"
      }`}
    >
      {paid ? (
        <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--emerald-text)]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {isFree ? "Confirmed" : "Paid & Confirmed"}
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--mustard)] bg-[#B58E38]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--mustard-text)]">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {team.status === "PAYMENT_PENDING"
            ? "Submitted — Awaiting Verification"
            : isFree
              ? "Incomplete"
              : "Incomplete — UPI Payment Required"}
        </div>
      )}

      <h1 id="main-content" tabIndex={-1} className="font-brand mt-4 text-3xl font-semibold text-[var(--gold)]">
        Team Saved: {team.code}
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        {isFree && paid ? (
          <>
            <strong>{team.name}</strong> is confirmed for <strong>{team.eventName}</strong>{" "}
            ({team.memberCount} members). A confirmation email will be sent shortly to the team lead.
          </>
        ) : (
          <>
            <strong>{team.name}</strong> is saved for <strong>{team.eventName}</strong>{" "}
            ({team.memberCount} members). Pay via UPI QR below and submit your 12-digit UTR and screenshot.
            Only a Super Admin verification confirms your registration.
          </>
        )}
      </p>

      {isFree ? (
        <div className="mt-6 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
          {paid && team.whatsappCommunityUrl ? (
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--emerald-text)]">
                WhatsApp Community Unlocked
              </p>
              <a
                href={team.whatsappCommunityUrl}
                rel="noopener noreferrer"
                target="_blank"
                className="mt-1 inline-block text-sm font-medium text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]"
              >
                Join Official {team.eventName} WhatsApp Community
              </a>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              Your team QR and dashboard features are now unlocked.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-6">
          <UpiPaymentPanel teamId={team.id} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href={`/dashboard/${team.eventSlug}`}
          className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--border-default)] px-5 text-sm text-[var(--text-primary)] hover:border-[var(--gold)]"
        >
          Go to Dashboard
        </Link>
      </div>
    </div>
  );
}
