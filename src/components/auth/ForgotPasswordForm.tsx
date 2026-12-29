"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";
import { PasswordRulesChecklist } from "@/components/auth/PasswordRulesChecklist";

type Step = "REQUEST" | "VERIFY" | "RESET" | "DONE";

export function ForgotPasswordForm() {
  const [step, setStep] = useState<Step>("REQUEST");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function requestResetOtp() {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await apiPostJson<{
        message?: string;
        cooldownSeconds?: number;
        error?: { code?: string; message?: string; retryAfterSeconds?: number };
      }>("/api/auth/otp/send", { email, purpose: "PASSWORD_RESET" });
      if (!res.ok) {
        if (res.data.error?.code === "OTP_COOLDOWN") {
          setCooldown(res.data.error.retryAfterSeconds ?? 90);
          setStep("VERIFY");
        }
        setError(res.data.error?.message ?? "Could not process request.");
        return;
      }
      setCooldown(res.data.cooldownSeconds ?? 90);
      setMessage(res.data.message ?? "If an account exists for that email, a code has been sent.");
      setStep("VERIFY");
    } catch {
      setError("Network error while requesting verification code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function sendResetOtp(e: React.FormEvent) {
    e.preventDefault();
    await requestResetOtp();
  }

  async function verifyResetOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiPostJson<{ verificationToken?: string; error?: { message?: string } }>(
        "/api/auth/otp/verify",
        { email, purpose: "PASSWORD_RESET", code },
      );
      if (!res.ok || !res.data.verificationToken) {
        setError(res.data.error?.message ?? "The verification code is invalid or expired.");
        return;
      }
      setVerificationToken(res.data.verificationToken);
      setStep("RESET");
    } catch {
      setError("Network error while verifying code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiPostJson<{ message?: string; error?: { message?: string } }>(
        "/api/auth/password/reset",
        { email, verificationToken, newPassword },
      );
      if (!res.ok) {
        setError(res.data.error?.message ?? "Could not update password.");
        return;
      }
      setMessage(res.data.message ?? "Password updated. You can now sign in.");
      setStep("DONE");
    } catch {
      setError("Network error while updating password. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="editorial-card rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-7 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--burnt-orange-text)]">
        Account Recovery
      </p>
      <h1
        id="main-content"
        tabIndex={-1}
        className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)]"
      >
        Reset Password
      </h1>

      {message && (
        <div
          aria-live="polite"
          className="mt-5 flex items-start gap-2.5 rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/15 px-3.5 py-3 text-sm text-[var(--emerald-text)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 px-3.5 py-3 text-sm text-[var(--maroon-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {step === "REQUEST" && (
        <form onSubmit={sendResetOtp} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-[var(--text-primary)]">
              Registered Team-Lead Email
            </label>
            <input
              id="reset-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
          >
            {loading ? "Sending code..." : "Send Verification Code"}
          </button>
        </form>
      )}

      {step === "VERIFY" && (
        <form onSubmit={verifyResetOtp} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reset-code" className="block text-sm font-medium text-[var(--text-primary)]">
              6-Digit Code
            </label>
            <span id="reset-code-hint" className="mt-0.5 block text-xs text-[var(--text-muted)]">
              Expires in 10 minutes. Maximum 5 attempts.
            </span>
            <input
              id="reset-code"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              aria-describedby="reset-code-hint"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 font-mono text-base tracking-[0.35em] text-[var(--gold-bright)]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
          >
            {loading ? "Verifying..." : "Verify Code"}
          </button>
          <button
            type="button"
            disabled={loading || cooldown > 0}
            onClick={() => void requestResetOtp()}
            className="min-h-[40px] w-full rounded-sm border border-[var(--border-default)] bg-transparent px-4 text-xs font-medium text-[var(--gold)] hover:border-[var(--gold)] disabled:opacity-50"
          >
            {cooldown > 0 ? `Resend OTP (${cooldown}s)` : "Resend OTP"}
          </button>
        </form>
      )}

      {step === "RESET" && (
        <form onSubmit={submitNewPassword} className="mt-6 space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium text-[var(--text-primary)]">
              New Password
            </label>
            <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
              All previous sessions will be signed out.
            </span>
            <input
              id="new-password"
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              aria-describedby="new-password-hint"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
            />
            <PasswordRulesChecklist id="new-password-hint" password={newPassword} />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
          >
            {loading ? "Updating..." : "Update Password"}
          </button>
        </form>
      )}

      <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-sm text-[var(--text-secondary)]">
        <Link href="/auth/login" className="text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
          &larr; Back to Login
        </Link>
      </p>
    </div>
  );
}
