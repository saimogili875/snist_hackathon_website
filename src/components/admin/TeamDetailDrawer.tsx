"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Send, ShieldAlert, X } from "lucide-react";
import { apiPostJson, getCsrfToken } from "@/lib/client-csrf";
import { formatIst } from "@/lib/time";

interface TeamDetailData {
  id: string;
  code: string;
  name: string;
  status: string;
  statusReason: string | null;
  event: { id: string; name: string; slug: string; feePaise: number; currency: string };
  problemStatement: { code: string; track: string; title: string } | null;
  members: Array<{
    id: string;
    name: string;
    email: string;
    phoneE164: string;
    college: string;
    academicYear: string;
    rollNumber: string;
    isLead: boolean;
  }>;
  paymentSubmissions: Array<{
    id: string;
    utr: string | null;
    amountPaise: number;
    status: string;
    rejectReason: string | null;
    createdAt: string;
    reviewedAt: string | null;
    reviewedBy: { email: string } | null;
  }>;
  submissions: Array<{
    id: string;
    type: string;
    version: number;
    title: string | null;
    url: string | null;
    fileNameOriginal: string | null;
    reviewStatus: string;
    reviewerNotes: string | null;
    createdAt: string;
  }>;
  qrTokens: Array<{
    id: string;
    purpose: string;
    issuedAt: string;
    revokedAt: string | null;
    revokeReason: string | null;
  }>;
  checkIns: Array<{
    id: string;
    memberId: string;
    checkedInAt: string;
  }>;
  couponRedemptions: Array<{
    id: string;
    memberId: string;
    redeemedAt: string;
    meal: { name: string };
  }>;
}

export function TeamDetailDrawer({
  teamId,
  onClose,
  onTeamUpdated,
  onFeedback,
}: {
  teamId: string;
  onClose: () => void;
  onTeamUpdated: () => void;
  onFeedback: (fb: { kind: "ok" | "err"; text: string }) => void;
}) {
  const [team, setTeam] = useState<TeamDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState("");
  const [statusReason, setStatusReason] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);

  const [qrPurpose, setQrPurpose] = useState<"ENTRY" | "MEAL" | "DESK">("ENTRY");
  const [qrReason, setQrReason] = useState("");
  const [qrBusy, setQrBusy] = useState(false);

  const [payChannel, setPayChannel] = useState<"EMAIL" | "WHATSAPP" | "BOTH">("EMAIL");
  const [payBusy, setPayBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/teams/${teamId}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const j = (await res.json().catch(() => ({}))) as {
        team?: TeamDetailData;
        error?: { message?: string };
      };
      if (!res.ok || !j.team) {
        setError(j.error?.message ?? "Failed to load team details.");
        setTeam(null);
        return;
      }
      setTeam(j.team);
      setNextStatus(j.team.status);
    } catch {
      setError("Network error while loading team details.");
      setTeam(null);
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleStatusSave() {
    if (!team) return;
    const needsReason = nextStatus === "ON_HOLD" || nextStatus === "REJECTED";
    if (needsReason && !statusReason.trim()) {
      onFeedback({ kind: "err", text: `A reason is required when setting status to ${nextStatus}.` });
      return;
    }
    setStatusBusy(true);
    try {
      const csrf = await getCsrfToken();
      const res = await fetch(`/api/admin/teams/${team.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({
          status: nextStatus,
          ...(statusReason.trim() ? { statusReason: statusReason.trim() } : {}),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        onFeedback({ kind: "err", text: j.error?.message ?? "Could not update team status." });
        return;
      }
      onFeedback({ kind: "ok", text: `Updated ${team.code} status to ${nextStatus} (audit logged).` });
      setStatusReason("");
      void loadDetail();
      onTeamUpdated();
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleQrReissue() {
    if (!team) return;
    if (qrReason.trim().length < 2) {
      onFeedback({ kind: "err", text: "Enter a reason (at least 2 characters) to reissue QR." });
      return;
    }
    setQrBusy(true);
    try {
      const res = await apiPostJson<{ error?: { message?: string } }>(
        `/api/admin/teams/${team.id}/qr/reissue`,
        { purpose: qrPurpose, reason: qrReason.trim() },
      );
      if (!res.ok) {
        onFeedback({ kind: "err", text: res.data.error?.message ?? "QR reissue failed." });
        return;
      }
      onFeedback({ kind: "ok", text: `Reissued ${qrPurpose} QR for ${team.code} (audit logged).` });
      setQrReason("");
      void loadDetail();
    } finally {
      setQrBusy(false);
    }
  }

  async function handleSendPaymentLink() {
    if (!team) return;
    setPayBusy(true);
    try {
      const res = await apiPostJson<{
        sentCount?: number;
        failedCount?: number;
        skippedCount?: number;
        errors?: string[];
        error?: { message?: string };
      }>("/api/admin/notifications/payment-link", {
        teamId: team.id,
        channel: payChannel,
      });
      if (!res.ok) {
        onFeedback({ kind: "err", text: res.data.error?.message ?? "Failed to send payment link." });
        return;
      }
      const { sentCount = 0, failedCount = 0, skippedCount = 0, errors = [] } = res.data;
      if (failedCount > 0 && sentCount === 0) {
        onFeedback({ kind: "err", text: errors[0] ?? "Payment link dispatch failed." });
      } else {
        onFeedback({
          kind: "ok",
          text: `Payment link for ${team.code}: ${sentCount} sent, ${skippedCount} skipped, ${failedCount} failed (audit logged).`,
        });
      }
    } finally {
      setPayBusy(false);
    }
  }

  const memberNameById = new Map(team?.members.map((m) => [m.id, m.name]) ?? []);
  const canSendPaymentLink =
    team && (team.status === "INCOMPLETE" || team.status === "PAYMENT_PENDING");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-detail-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/80"
    >
      <div className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <p className="font-mono text-xs text-[var(--gold)]">{team?.code ?? "Team Detail"}</p>
            <h2 id="team-detail-title" className="font-brand text-2xl font-semibold text-[var(--text-primary)]">
              {team?.name ?? "Loading..."}
            </h2>
            {team && (
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {team.event.name} &middot; Status:{" "}
                <strong className="text-[var(--gold-bright)]">{team.status}</strong>
                {team.statusReason ? ` (${team.statusReason})` : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close team details"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--gold)] hover:text-[var(--gold)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <div className="py-12 text-center text-sm text-[var(--text-muted)]">
            Loading team details...
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 p-4 text-sm text-[var(--maroon-text)]">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadDetail()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {!loading && !error && team && (
          <div className="mt-5 space-y-6 text-xs">
            {/* Problem Statement */}
            <section className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
              <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                Track / Problem Statement
              </h3>
              <p className="mt-1.5 text-sm text-[var(--text-primary)]">
                {team.problemStatement
                  ? `${team.problemStatement.code} — ${team.problemStatement.track}: ${team.problemStatement.title}`
                  : "Not selected yet"}
              </p>
            </section>

            {/* Members */}
            <section className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
              <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                Members ({team.members.length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {team.members.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-primary)]">
                        {m.name}{" "}
                        {m.isLead && (
                          <span className="ml-1.5 rounded-sm bg-[#D4AF5A]/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--gold-bright)]">
                            Lead
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[var(--text-muted)]">{m.rollNumber}</span>
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {m.email} &middot; <span className="font-mono">{m.phoneE164}</span>
                    </p>
                    <p className="mt-0.5 text-[var(--text-muted)]">
                      {m.college} &middot; {m.academicYear}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Admin Actions */}
            <section className="space-y-4 rounded-sm border border-[var(--border-gold)] bg-black p-4">
              <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                Admin Actions
              </h3>

              {/* Change Status */}
              <div className="space-y-2 border-b border-[var(--border-subtle)] pb-4">
                <label htmlFor="drawer-status-select" className="block text-[var(--text-secondary)]">
                  Change Status
                </label>
                <div className="flex flex-wrap gap-2">
                  <select
                    id="drawer-status-select"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                    className="rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  >
                    {["INCOMPLETE", "PAYMENT_PENDING", "PAID", "ON_HOLD", "REJECTED", "REFUNDED"].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Reason (required for ON_HOLD / REJECTED)"
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    className="min-w-[200px] flex-1 rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={statusBusy || nextStatus === team.status}
                    onClick={() => void handleStatusSave()}
                    className="rounded-sm bg-[var(--gold)] px-3 py-1.5 font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
                  >
                    {statusBusy ? "Saving..." : "Update Status"}
                  </button>
                </div>
              </div>

              {/* Reissue QR */}
              <div className="space-y-2 border-b border-[var(--border-subtle)] pb-4">
                <label htmlFor="drawer-qr-purpose" className="block text-[var(--text-secondary)]">
                  Reissue QR Token
                </label>
                <div className="flex flex-wrap gap-2">
                  <select
                    id="drawer-qr-purpose"
                    value={qrPurpose}
                    onChange={(e) => setQrPurpose(e.target.value as "ENTRY" | "MEAL" | "DESK")}
                    className="rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="ENTRY">ENTRY</option>
                    <option value="MEAL">MEAL</option>
                    <option value="DESK">DESK</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Reason for reissuing QR..."
                    value={qrReason}
                    onChange={(e) => setQrReason(e.target.value)}
                    className="min-w-[200px] flex-1 rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={qrBusy}
                    onClick={() => void handleQrReissue()}
                    className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--gold)] hover:bg-[#D4AF5A]/15 disabled:opacity-50"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {qrBusy ? "Reissuing..." : "Reissue QR"}
                  </button>
                </div>
              </div>

              {/* Resend Payment Link */}
              {canSendPaymentLink && (
                <div className="space-y-2">
                  <label htmlFor="drawer-pay-channel" className="block text-[var(--text-secondary)]">
                    Send Payment Link (Unpaid Team)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <select
                      id="drawer-pay-channel"
                      value={payChannel}
                      onChange={(e) => setPayChannel(e.target.value as "EMAIL" | "WHATSAPP" | "BOTH")}
                      className="rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    >
                      <option value="EMAIL">Email</option>
                      <option value="WHATSAPP">WhatsApp</option>
                      <option value="BOTH">Email &amp; WhatsApp</option>
                    </select>
                    <button
                      type="button"
                      disabled={payBusy}
                      onClick={() => void handleSendPaymentLink()}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[var(--teal)] px-3 py-1.5 font-semibold text-black hover:opacity-90 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {payBusy ? "Sending..." : "Send Payment Link"}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Payments */}
            <section className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
              <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                UPI Payment Submissions ({team.paymentSubmissions.length})
              </h3>
              {team.paymentSubmissions.length === 0 ? (
                <p className="mt-2 text-[var(--text-muted)]">No UPI payment submissions.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {team.paymentSubmissions.map((p) => (
                    <div key={p.id} className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="flex justify-between">
                        <span className="font-medium text-[var(--text-primary)]">
                          INR {(p.amountPaise / 100).toLocaleString("en-IN")} &middot; {p.status}
                        </span>
                        <span className="font-mono text-[var(--text-muted)]">
                          {formatIst(new Date(p.reviewedAt ?? p.createdAt))}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[var(--text-muted)]">
                        UTR: {p.utr ?? "Not provided"}
                        {p.reviewedBy ? ` · Reviewed by ${p.reviewedBy.email}` : ""}
                        {p.rejectReason ? ` — Reason: ${p.rejectReason}` : ""}
                      </p>
                      <a
                        href={`/api/payments/${p.id}/screenshot`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-block text-xs text-[var(--gold)] underline"
                      >
                        View Screenshot
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Submissions */}
            <section className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
              <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                Submissions ({team.submissions.length})
              </h3>
              {team.submissions.length === 0 ? (
                <p className="mt-2 text-[var(--text-muted)]">No submissions yet.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {team.submissions.map((s) => (
                    <div key={s.id} className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <div className="flex justify-between">
                        <span className="font-medium text-[var(--text-primary)]">
                          {s.type} v{s.version}: {s.title ?? "Untitled"}
                        </span>
                        <span className="text-[var(--gold)]">{s.reviewStatus}</span>
                      </div>
                      {(s.url || s.fileNameOriginal) && (
                        <p className="mt-1 truncate text-[var(--teal-text)]">{s.url ?? s.fileNameOriginal}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* QR Status, Check-ins & Food Coupons */}
            <div className="grid gap-4 sm:grid-cols-2">
              <section className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
                <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                  QR Tokens ({team.qrTokens.length})
                </h3>
                {team.qrTokens.length === 0 ? (
                  <p className="mt-2 text-[var(--text-muted)]">No QR tokens issued.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {team.qrTokens.map((q) => (
                      <li key={q.id} className="flex justify-between border-b border-[var(--border-subtle)] pb-1">
                        <span>{q.purpose}</span>
                        <span className={q.revokedAt ? "text-[var(--maroon-text)]" : "text-[var(--emerald-text)]"}>
                          {q.revokedAt ? "REVOKED" : "ACTIVE"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
                <h3 className="font-semibold uppercase tracking-wider text-[var(--gold)]">
                  Check-ins ({team.checkIns.length}) &amp; Meals ({team.couponRedemptions.length})
                </h3>
                {team.checkIns.length === 0 && team.couponRedemptions.length === 0 ? (
                  <p className="mt-2 text-[var(--text-muted)]">No check-ins or meals redeemed.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {team.checkIns.map((c) => (
                      <li key={c.id}>
                        Check-in: <strong>{memberNameById.get(c.memberId) ?? "Member"}</strong> (
                        {formatIst(new Date(c.checkedInAt))})
                      </li>
                    ))}
                    {team.couponRedemptions.map((r) => (
                      <li key={r.id}>
                        Meal ({r.meal.name}): <strong>{memberNameById.get(r.memberId) ?? "Member"}</strong> (
                        {formatIst(new Date(r.redeemedAt))})
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
