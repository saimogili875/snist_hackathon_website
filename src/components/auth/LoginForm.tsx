"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Mail } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

interface LoginResponse {
  ok?: boolean;
  redirectTo?: string;
  error?: { message?: string };
}

interface SendOtpResponse {
  ok?: boolean;
  message?: string;
  cooldownSeconds?: number;
  error?: { code?: string; message?: string; retryAfterSeconds?: number };
}

export function LoginForm({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSentMessage, setOtpSentMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function onSubmitPassword(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiPostJson<LoginResponse>("/api/auth/login", {
        email,
        password,
      });
      if (!result.ok) {
        setError(result.data.error?.message ?? "Invalid email or password.");
        return;
      }
      router.push(result.data.redirectTo ?? "/auth/register");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function onSendLoginOtp() {
    setError(null);
    setOtpSentMessage(null);
    if (!email.trim()) {
      setError("Enter your registered team-lead email first.");
      return;
    }
    setSendingOtp(true);
    try {
      const result = await apiPostJson<SendOtpResponse>("/api/auth/otp/send", {
        email,
        purpose: "LOGIN_OTP",
      });
      if (!result.ok) {
        if (result.data.error?.code === "OTP_COOLDOWN") {
          setCooldown(result.data.error.retryAfterSeconds ?? 90);
        }
        setError(result.data.error?.message ?? "Could not send verification code.");
        return;
      }
      setOtpSentMessage(
        result.data.message ??
          "If a team-leader account exists for that email, a login code has been sent.",
      );
      setCooldown(result.data.cooldownSeconds ?? 90);
    } catch {
      setError("Network error while requesting login code.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function onSubmitOtp(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiPostJson<LoginResponse>("/api/auth/login-otp", {
        email,
        code: otpCode,
      });
      if (!result.ok) {
        setError(result.data.error?.message ?? "The verification code is invalid or expired.");
        return;
      }
      router.push(result.data.redirectTo ?? "/auth/register");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode(next: "password" | "otp") {
    setMode(next);
    setError(null);
    setOtpSentMessage(null);
  }

  return (
    <div className="editorial-card rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-7 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--mustard-text)]">
        Team Lead &amp; Staff Access
      </p>
      <h1
        id="main-content"
        tabIndex={-1}
        className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)]"
      >
        Participant Login
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        {mode === "password"
          ? "Sign in with your registered team-lead email and password."
          : "Team leaders can sign in with a one-time 6-digit email code."}
      </p>

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 px-3.5 py-3 text-sm text-[var(--maroon-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {otpSentMessage && (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-sm border border-[var(--emerald)] bg-[var(--emerald)]/10 px-3.5 py-3 text-sm text-[var(--emerald-text)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{otpSentMessage}</span>
        </div>
      )}

      {mode === "password" ? (
        <form onSubmit={onSubmitPassword} className="mt-6 space-y-5">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-[var(--text-primary)]">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--gold)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="block text-sm font-medium text-[var(--text-primary)]">
                Password
              </label>
              <Link
                href="/auth/forgot-password"
                className="text-xs text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--gold)]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-5 text-sm font-semibold text-black transition-colors hover:bg-[var(--gold-bright)] disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Sign In"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => switchMode("otp")}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-sm border border-[var(--border-default)] bg-transparent px-4 text-sm font-medium text-[var(--gold)] transition-colors hover:border-[var(--gold)] hover:bg-[var(--bg-elevated)]"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Login with OTP instead
          </button>
        </form>
      ) : (
        <form onSubmit={onSubmitOtp} className="mt-6 space-y-5">
          <div>
            <label htmlFor="login-otp-email" className="block text-sm font-medium text-[var(--text-primary)]">
              Team-Lead Email Address
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="login-otp-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--gold)]"
              />
              <button
                type="button"
                onClick={onSendLoginOtp}
                disabled={sendingOtp || cooldown > 0}
                className="shrink-0 rounded-sm border border-[var(--gold)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--gold)] transition-colors hover:bg-[var(--gold)] hover:text-black disabled:opacity-50"
              >
                {sendingOtp
                  ? "Sending..."
                  : cooldown > 0
                    ? `Resend (${cooldown}s)`
                    : "Send Code"}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="login-otp-code" className="block text-sm font-medium text-[var(--text-primary)]">
                6-Digit Login Code
              </label>
              <Link
                href="/auth/forgot-password"
                className="text-xs text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="login-otp-code"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
              placeholder="000000"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 font-mono text-base tracking-[0.3em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--gold)]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || otpCode.length !== 6}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-5 text-sm font-semibold text-black transition-colors hover:bg-[var(--gold-bright)] disabled:opacity-60"
          >
            {submitting ? "Verifying..." : "Verify & Sign In"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => switchMode("password")}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-sm border border-[var(--border-default)] bg-transparent px-4 text-sm font-medium text-[var(--gold)] transition-colors hover:border-[var(--gold)] hover:bg-[var(--bg-elevated)]"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Use password instead
          </button>
        </form>
      )}

      <div className="my-6 flex items-center gap-3 text-xs text-[var(--text-muted)]" aria-hidden="true">
        <span className="h-px flex-1 bg-[var(--border-subtle)]" />
        <span>or</span>
        <span className="h-px flex-1 bg-[var(--border-subtle)]" />
      </div>

      <a
        href="/api/auth/google/start"
        className="inline-flex min-h-[42px] w-full items-center justify-center rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
      >
        Continue with Google
      </a>
      <p className="mt-2.5 text-center text-xs text-[var(--text-muted)]">
        Google sign-in works only for already registered emails. New teams should register first.
      </p>

      <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-sm text-[var(--text-secondary)]">
        New to NavaSrushti&apos;27?{" "}
        <Link href="/auth/register" className="font-medium text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
          Register your team
        </Link>
      </p>
    </div>
  );
}
