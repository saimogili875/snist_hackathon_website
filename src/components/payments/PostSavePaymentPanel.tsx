"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Lock, RefreshCw } from "lucide-react";
import {
  RazorpayCheckoutButton,
  checkServerPaymentStatus,
  type RazorpayOrderPayload,
  type VerifyHintPayload,
} from "@/components/payments/RazorpayCheckoutButton";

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
  const initiallyConfirmed = isFree && (team.confirmed === true || team.status === "PAID");

  const [checking, setChecking] = useState(false);
  const [order, setOrder] = useState<RazorpayOrderPayload | null>(null);
  const [status, setStatus] = useState<string>(team.status ?? (initiallyConfirmed ? "PAID" : "INCOMPLETE"));
  const [paid, setPaid] = useState(initiallyConfirmed);
  const [communityUrl, setCommunityUrl] = useState<string | null>(
    initiallyConfirmed ? (team.whatsappCommunityUrl ?? null) : null,
  );
  const [notice, setNotice] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);

  const feeInr = ((order?.amountPaise ?? team.feePaise) / 100).toLocaleString("en-IN");

  function applyStatus(data: VerifyHintPayload) {
    setStatus(data.status ?? status);
    setPaid(data.paid === true);
    setCommunityUrl(data.paid ? (data.whatsappCommunityUrl ?? null) : null);
  }

  async function handleCheckStatus() {
    setNotice(null);
    setChecking(true);
    try {
      const { ok, data } = await checkServerPaymentStatus(team.id, order?.razorpayOrderId);
      if (!ok) {
        setNotice({ kind: "err", text: data.error?.message ?? "Unable to check payment status." });
        return;
      }
      applyStatus(data);
      if (data.paid) {
        setNotice({ kind: "ok", text: "Payment verified on the server. Your registration is confirmed." });
      } else if (data.paymentState === "authorized_pending_capture") {
        setNotice({ kind: "info", text: "Payment is authorized and awaiting capture confirmation." });
      } else {
        setNotice({ kind: "info", text: "No captured payment verified yet." });
      }
    } catch {
      setNotice({ kind: "err", text: "Network error while checking payment status." });
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={`editorial-card rounded-sm border bg-[var(--bg-surface)] p-7 sm:p-9 ${paid ? "border-[var(--emerald)]" : "border-[var(--mustard)]"}`}>
      {paid ? (
        <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--emerald-text)]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {isFree ? "Confirmed" : "Paid & Confirmed"}
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--mustard)] bg-[#B58E38]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--mustard-text)]">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {status === "PAYMENT_PENDING" ? "Incomplete — Payment Pending" : isFree ? "Incomplete" : "Incomplete — Payment Required"}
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
            ({team.memberCount} members). Only a server-verified Razorpay webhook or
            reconciliation check confirms your registration.
          </>
        )}
      </p>

      {notice && (
        <div
          role={notice.kind === "err" ? "alert" : "status"}
          className={`mt-4 flex items-start gap-2 rounded-sm border px-3.5 py-2.5 text-sm ${
            notice.kind === "err"
              ? "border-[var(--maroon)] bg-[#7A2E3A]/15 text-[var(--maroon-text)]"
              : notice.kind === "ok"
                ? "border-[var(--emerald)] bg-[#3D6E52]/15 text-[var(--emerald-text)]"
                : "border-[var(--mustard)] bg-[#B58E38]/15 text-[var(--mustard-text)]"
          }`}
        >
          {notice.kind === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="mt-6 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
        {!isFree && (
          <>
            <p className="text-[var(--text-muted)]">Registration Fee (verified from server)</p>
            <p className="font-brand mt-1 text-2xl font-semibold text-[var(--gold-bright)]">
              {order?.currency ?? team.currency} {feeInr}
            </p>

            {order && (
              <p className="mt-2 font-mono text-xs text-[var(--text-secondary)]">
                Order: {order.razorpayOrderId} {order.reused ? "(reused active order)" : ""}
                {order.mockMode ? " · Mock test mode" : ""}
              </p>
            )}
          </>
        )}

        {paid && communityUrl ? (
          <div className={isFree ? "" : "mt-4 border-t border-[var(--border-subtle)] pt-3"}>
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--emerald-text)]">
              WhatsApp Community Unlocked
            </p>
            <a
              href={communityUrl}
              rel="noopener noreferrer"
              target="_blank"
              className="mt-1 inline-block text-sm font-medium text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]"
            >
              Join Official {team.eventName} WhatsApp Community
            </a>
          </div>
        ) : paid && isFree ? (
          <p className="text-xs text-[var(--text-muted)]">
            Your team QR and dashboard features are now unlocked.
          </p>
        ) : (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            WhatsApp community link unlocks only after server-verified payment.
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        {!paid && !isFree && (
          <RazorpayCheckoutButton
            teamId={team.id}
            teamCode={team.code}
            eventName={team.eventName}
            label={order ? "Resume Payment (Razorpay)" : "Pay Now (Razorpay)"}
            disabled={checking}
            className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-6 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
            onOrderReady={(o) => {
              setOrder(o);
              setStatus(o.teamStatus);
            }}
            onStatusUpdate={applyStatus}
            onFeedback={setNotice}
          />
        )}

        {!paid && !isFree && (
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckStatus()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-[var(--border-default)] px-5 text-sm text-[var(--text-primary)] hover:border-[var(--gold)] disabled:opacity-60"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh Verified Status
          </button>
        )}

        <Link
          href={team.eventSlug === "ideathon" ? "/dashboard/ideathon" : "/dashboard/hackathon"}
          className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--border-default)] px-5 text-sm text-[var(--text-primary)] hover:border-[var(--gold)]"
        >
          Go to Dashboard
        </Link>
      </div>
    </div>
  );
}
