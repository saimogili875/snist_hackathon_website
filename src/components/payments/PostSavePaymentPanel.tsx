"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Lock, RefreshCw } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

interface OrderResponse {
  order?: {
    orderId: string;
    razorpayOrderId: string;
    amountPaise: number;
    currency: string;
    reused: boolean;
    mockMode: boolean;
    keyId: string | null;
    teamStatus: string;
  };
  error?: { message?: string };
}

interface VerifyHintResponse {
  status?: string;
  paid?: boolean;
  whatsappCommunityUrl?: string | null;
  error?: { message?: string };
}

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
  };
}) {
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<OrderResponse["order"] | null>(null);
  const [status, setStatus] = useState<string>("INCOMPLETE");
  const [paid, setPaid] = useState(false);
  const [communityUrl, setCommunityUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const feeInr = ((order?.amountPaise ?? team.feePaise) / 100).toLocaleString("en-IN");

  async function handleStartPayment() {
    setError(null);
    setBusy(true);
    try {
      const res = await apiPostJson<OrderResponse>("/api/payments/orders", {
        teamId: team.id,
      });
      if (!res.ok || !res.data.order) {
        setError(res.data.error?.message ?? "Unable to create payment order.");
        return;
      }
      setOrder(res.data.order);
      setStatus(res.data.order.teamStatus);
    } catch {
      setError("Network error while creating payment order.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckStatus() {
    setError(null);
    setBusy(true);
    try {
      const res = await apiPostJson<VerifyHintResponse>("/api/payments/verify-hint", {
        teamId: team.id,
        ...(order?.razorpayOrderId ? { razorpayOrderId: order.razorpayOrderId } : {}),
      });
      if (!res.ok) {
        setError(res.data.error?.message ?? "Unable to check payment status.");
        return;
      }
      setStatus(res.data.status ?? status);
      setPaid(res.data.paid === true);
      setCommunityUrl(res.data.paid ? (res.data.whatsappCommunityUrl ?? null) : null);
    } catch {
      setError("Network error while checking payment status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`editorial-card rounded-sm border bg-[var(--bg-surface)] p-7 sm:p-9 ${paid ? "border-[var(--emerald)]" : "border-[var(--mustard)]"}`}>
      {paid ? (
        <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--emerald-text)]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Paid &amp; Confirmed
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--mustard)] bg-[#B58E38]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--mustard-text)]">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {status === "PAYMENT_PENDING" ? "Incomplete — Payment Pending" : "Incomplete — Payment Required"}
        </div>
      )}

      <h1 id="main-content" tabIndex={-1} className="font-brand mt-4 text-3xl font-semibold text-[var(--gold)]">
        Team Saved: {team.code}
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        <strong>{team.name}</strong> is saved for <strong>{team.eventName}</strong>{" "}
        ({team.memberCount} members). Only a server-verified Razorpay webhook or
        reconciliation check confirms your registration.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 px-3.5 py-2.5 text-sm text-[var(--maroon-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-6 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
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

        {paid && communityUrl ? (
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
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
        ) : (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            WhatsApp community link unlocks only after server-verified payment.
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        {!paid && team.feePaise <= 0 && (
          <span className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/15 px-5 text-sm font-semibold text-[var(--emerald-text)]">
            No payment required (Free &mdash; &#8377;0)
          </span>
        )}
        {!paid && team.feePaise > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={handleStartPayment}
            className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-6 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
          >
            {busy ? "Please wait..." : order ? "Resume Razorpay Order" : "Pay Now (Razorpay)"}
          </button>
        )}

        {!paid && (
          <button
            type="button"
            disabled={busy}
            onClick={handleCheckStatus}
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
