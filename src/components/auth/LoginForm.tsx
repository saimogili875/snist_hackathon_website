"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

interface LoginResponse {
  ok?: boolean;
  redirectTo?: string;
  error?: { message?: string };
}

export function LoginForm({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: React.FormEvent) {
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
        Sign in with your registered team-lead email and password.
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

      <form onSubmit={onSubmit} className="mt-6 space-y-5">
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
      </form>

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
