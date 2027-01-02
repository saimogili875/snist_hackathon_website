"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  RefreshCw,
  Upload,
} from "lucide-react";
import { compressPaymentScreenshot } from "@/lib/compress-image";

interface UpiPaymentPayload {
  teamId: string;
  teamCode: string;
  teamName: string;
  leadName: string;
  leadCollege: string;
  teamStatus: string;
  eventName: string;
  eventSlug: string;
  amountPaise: number;
  currency: string;
  isFree: boolean;
  vpa: string;
  payeeName: string;
  upiUri: string;
  upiFallbackUri: string;
  qrDataUrl: string;
  fallbackQrDataUrl: string;
  latestSubmission: {
    id: string;
    utr: string | null;
    amountPaise: number;
    status: "SUBMITTED" | "APPROVED" | "REJECTED";
    rejectReason: string | null;
    createdAt: string;
    reviewedAt: string | null;
    screenshotUrl: string;
  } | null;
  whatsappCommunityUrl: string | null;
}

export function UpiPaymentPanel({
  teamId,
  compact = false,
  onStatusChanged,
}: {
  teamId: string;
  compact?: boolean;
  onStatusChanged?: () => void;
}) {
  const [info, setInfo] = useState<UpiPaymentPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showFallbackQr, setShowFallbackQr] = useState(false);
  const [utr, setUtr] = useState("");
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/payment`, { cache: "no-store" });
      const data = (await res.json()) as {
        payment?: UpiPaymentPayload;
        error?: { message?: string };
      };
      if (!res.ok || !data.payment) {
        setNotice({
          kind: "err",
          text: data.error?.message ?? "Unable to load UPI payment details.",
        });
        return;
      }
      setInfo(data.payment);
    } catch {
      setNotice({ kind: "err", text: "Network error while loading UPI payment details." });
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  async function handleCopyVpa() {
    if (!info?.vpa) return;
    try {
      await navigator.clipboard.writeText(info.vpa);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({ kind: "info", text: `UPI ID: ${info.vpa}` });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);

    const cleanedUtr = utr.trim();
    if (cleanedUtr.length > 0 && !/^[0-9]{12}$/.test(cleanedUtr)) {
      setNotice({ kind: "err", text: "UTR must be a 12-digit numeric reference number when provided." });
      return;
    }
    if (!screenshotFile) {
      setNotice({ kind: "err", text: "Please attach your UPI payment screenshot (PNG or JPEG)." });
      return;
    }
    if (screenshotFile.size > 2 * 1024 * 1024) {
      setNotice({ kind: "err", text: "Screenshot must be 2 MB or smaller." });
      return;
    }

    setSubmitting(true);
    try {
      const uploadFile = await compressPaymentScreenshot(screenshotFile);
      if (uploadFile.size > 2 * 1024 * 1024) {
        setNotice({ kind: "err", text: "Screenshot must be 2 MB or smaller even after compression." });
        return;
      }
      const csrfRes = await fetch("/api/csrf", { cache: "no-store" });
      const csrfData = (await csrfRes.json()) as { csrfToken?: string };
      const formData = new FormData();
      if (cleanedUtr.length > 0) {
        formData.append("utr", cleanedUtr);
      }
      formData.append("screenshot", uploadFile);

      const res = await fetch(`/api/teams/${teamId}/payment`, {
        method: "POST",
        headers: {
          "x-csrf-token": csrfData.csrfToken ?? "",
        },
        body: formData,
      });
      const data = (await res.json()) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        setNotice({
          kind: "err",
          text: data.error?.message ?? "Failed to submit payment proof.",
        });
        return;
      }

      setUtr("");
      setScreenshotFile(null);
      setNotice({
        kind: "ok",
        text: "Submitted, awaiting verification. An organiser will verify your transfer shortly.",
      });
      await loadInfo();
      onStatusChanged?.();
    } catch {
      setNotice({ kind: "err", text: "Network error while submitting payment proof." });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !info) {
    return (
      <div className="rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm text-[var(--text-muted)]">
        Loading UPI payment details...
      </div>
    );
  }

  if (!info) {
    return (
      <div className="rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 p-4 text-sm text-[var(--maroon-text)]">
        {notice?.text ?? "Unable to load payment details."}
      </div>
    );
  }

  const isPaid = info.teamStatus === "PAID";
  const isPending = info.teamStatus === "PAYMENT_PENDING";
  const isBlocked =
    info.teamStatus === "ON_HOLD" ||
    info.teamStatus === "REJECTED" ||
    info.teamStatus === "REFUNDED";
  const feeInr = (info.amountPaise / 100).toLocaleString("en-IN");
  const hackathonWaUrl = `https://wa.me/919441714975?text=${encodeURIComponent(
    [
      "Hi Satish, I completed NavaSrushti'27 Hackathon payment of ₹1,999.",
      `Team Name: ${info.teamName}`,
      `Leader Name: ${info.leadName}`,
      `College Name: ${info.leadCollege}`,
      `UTR / Transaction ID: ${utr.trim() || "(see attached screenshot)"}`,
      "I am sending my payment screenshot for verification.",
    ].join("\n"),
  )}`;

  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      {notice && (
        <div
          role={notice.kind === "err" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-sm border px-3.5 py-2.5 text-sm ${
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

      {info.latestSubmission?.status === "REJECTED" && info.teamStatus === "INCOMPLETE" && (
        <div
          role="alert"
          className="rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 px-4 py-3 text-sm text-[var(--maroon-text)]"
        >
          <p className="font-semibold">Previous Payment Submission Rejected</p>
          <p className="mt-1">
            {info.latestSubmission.utr ? (
              <>UTR <span className="font-mono">{info.latestSubmission.utr}</span> was rejected:{" "} </>
            ) : (
              <>Your submission was rejected:{" "} </>
            )}
            <strong>{info.latestSubmission.rejectReason ?? "Verification failed"}</strong>.
            Please submit a valid payment and screenshot below.
          </p>
        </div>
      )}

      {isPaid ? (
        <div className="rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/10 p-4 text-sm">
          <p className="font-semibold text-[var(--emerald-text)]">
            {info.isFree ? "Registration Confirmed (Free Event)" : "Payment Verified & Confirmed"}
          </p>
          {info.latestSubmission && (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Verified UTR: <span className="font-mono">{info.latestSubmission.utr}</span>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-3">
            {!info.isFree && (
              <a
                href={`/api/teams/${info.teamId}/receipt`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center rounded-sm border border-[var(--gold)] px-4 text-xs font-medium text-[var(--gold)] hover:bg-[#D4AF5A]/10"
              >
                View Payment Receipt
              </a>
            )}
          </div>
        </div>
      ) : isPending && info.latestSubmission ? (
        <div className="rounded-sm border border-[var(--mustard)] bg-[#B58E38]/10 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[var(--mustard-text)]">
              Submitted, awaiting verification
            </p>
            <button
              type="button"
              onClick={() => void loadInfo()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh Status
            </button>
          </div>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            {info.latestSubmission.utr ? (
              <>UTR: <span className="font-mono text-[var(--text-primary)]">{info.latestSubmission.utr}</span> &middot; </>
            ) : null}
            Amount: {info.currency} {feeInr}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Your registration is confirmed only after a Super Admin verifies the transfer in the bank statement.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {info.eventSlug === "hackathon" && (
              <a
                href={hackathonWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm bg-[var(--emerald)] px-3.5 text-xs font-semibold text-white hover:opacity-90"
              >
                Verify My Payment
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            <a
              href={info.latestSubmission.screenshotUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-[var(--gold)] underline underline-offset-4"
            >
              View Uploaded Screenshot
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : isBlocked ? (
        <div className="rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 p-4 text-sm text-[var(--maroon-text)]">
          Payment is currently blocked for status <strong>{info.teamStatus}</strong>. Please contact the help desk.
        </div>
      ) : !info.isFree ? (
        <div className="grid gap-5 md:grid-cols-2">
          {/* Left: UPI QR & Payee Details */}
          <div className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Scan & Pay via UPI
              </p>
              <span className="font-brand text-lg font-semibold text-[var(--gold-bright)]">
                {info.currency} {feeInr}
              </span>
            </div>

            <div className="mt-3 flex flex-col items-center">
              {info.eventSlug === "hackathon" && !showFallbackQr ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src="/images/hackathon-qr.jpg"
                  alt="NavaSrushti'27 Hackathon Payment QR — ₹1,999 Per Team (UPI ID: 9441714975-2@ybl)"
                  className="h-auto w-full max-w-[300px] rounded-sm object-contain"
                />
              ) : showFallbackQr ? (
                <div className="flex flex-col items-center gap-2 rounded-sm bg-white p-3 sm:flex-row sm:gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={info.fallbackQrDataUrl}
                    alt={`Plain UPI QR code for ${info.teamCode}`}
                    className="h-48 w-48 object-contain"
                  />
                  <div className="text-center text-black sm:text-left">
                    <p className="text-xs font-semibold uppercase tracking-wider text-neutral-600">
                      Amount to Pay
                    </p>
                    <p className="font-brand text-3xl font-bold text-black">
                      ₹{feeInr}
                    </p>
                    <p className="mt-1 text-[11px] text-neutral-600">
                      No fixed amount in QR — enter ₹{feeInr} in your UPI app.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-sm bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={info.qrDataUrl}
                    alt={`UPI QR code for ${info.teamCode}`}
                    className="h-48 w-48 object-contain"
                  />
                </div>
              )}
            </div>

            <div className="mt-3 space-y-1.5 text-xs">
              <p className="text-[var(--text-secondary)]">
                Payee: <strong className="text-[var(--text-primary)]">{info.payeeName}</strong>
              </p>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[var(--text-secondary)]">
                  UPI ID: <span className="font-mono text-[var(--gold)]">{info.vpa}</span>
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyVpa()}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-default)] px-2 py-1 text-[11px] hover:border-[var(--gold)]"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-[var(--text-muted)]">
                Note / Reference: <span className="font-mono">{info.teamCode}</span>
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {info.eventSlug === "hackathon" && (
                <a
                  href={hackathonWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-sm bg-[var(--emerald)] px-3.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Submit payment proof
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowFallbackQr((v) => !v)}
                className="inline-flex min-h-[38px] items-center rounded-sm border border-[var(--border-default)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--gold)]"
              >
                {showFallbackQr ? "Use Amount QR" : "Use Plain QR (No Amount)"}
              </button>
            </div>
            {info.eventSlug === "hackathon" && (
              <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                After payment, click Verify My Payment and send payment screenshot on WhatsApp. Team will be added to final participants group after verification.
              </p>
            )}
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              If your UPI app blocks pre-filled amounts, switch to Plain QR and enter ₹{feeInr} manually.
            </p>
          </div>

          {/* Right: UTR & Screenshot Submission */}
          <form onSubmit={(e) => void handleSubmit(e)} className="rounded-sm border border-[var(--border-subtle)] bg-black p-4 space-y-4">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--gold)]">
                Submit Payment Proof
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                After paying ₹{feeInr}, upload your payment screenshot (you can also optionally include your 12-digit UTR).
              </p>
            </div>

            <div>
              <label htmlFor={`utr-${teamId}`} className="block text-xs font-medium text-[var(--text-secondary)]">
                12-Digit UTR / UPI Reference Number (Optional)
              </label>
              <input
                id={`utr-${teamId}`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]{12}"
                maxLength={12}
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, "").slice(0, 12))}
                placeholder="e.g. 412345678901 (optional)"
                className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor={`screenshot-${teamId}`} className="block text-xs font-medium text-[var(--text-secondary)]">
                Payment Screenshot (PNG or JPEG, max 2 MB) *
              </label>
              <input
                id={`screenshot-${teamId}`}
                type="file"
                accept="image/png,image/jpeg"
                required
                onChange={(e) => setScreenshotFile(e.target.files?.[0] ?? null)}
                className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs file:mr-3 file:rounded-sm file:border-0 file:bg-[var(--gold)] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-black"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-sm bg-[var(--gold)] px-4 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Submitting..." : "Submit Payment Proof"}
            </button>

            <p className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              Food QR and problem statement lock unlock after Super Admin verification.
            </p>
          </form>
        </div>
      ) : null}
    </div>
  );
}
