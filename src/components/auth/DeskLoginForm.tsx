"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, QrCode } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

interface DeskLoginResponse {
  ok?: boolean;
  redirectTo?: string;
  user?: { id: string; email: string; role: string };
  error?: { message?: string };
}

export function DeskLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiPostJson<DeskLoginResponse>("/api/auth/login", {
        email,
        password,
        portal: "desk",
      });
      if (!result.ok) {
        if (result.status === 401) {
          setError(result.data.error?.message ?? "Invalid email or password.");
        } else if (result.status >= 500) {
          setError(
            result.data.error?.message ??
              "Server error while signing in. Please try again in a moment.",
          );
        } else {
          setError(result.data.error?.message ?? "Unable to sign in.");
        }
        return;
      }

      const role = result.data.user?.role;
      if (role !== "VOLUNTEER" && role !== "ORGANISER") {
        setError("This login is restricted to Volunteer Desk accounts.");
        return;
      }

      router.push(result.data.redirectTo ?? "/desk");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error && err.message && !/failed to fetch|network/i.test(err.message)
          ? err.message
          : "Unable to reach the server. Please check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="editorial-card rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-7 sm:p-8">
      <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-text)]">
        <QrCode className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
        <span>Volunteer Desk Portal</span>
      </div>
      <h1
        id="main-content"
        tabIndex={-1}
        className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)]"
      >
        Volunteer Desk Login
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        Sign in with your Volunteer Desk credentials for check-in, food coupons, and participant help.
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
          <label htmlFor="desk-login-email" className="block text-sm font-medium text-[var(--text-primary)]">
            Volunteer Desk Email
          </label>
          <input
            id="desk-login-email"
            type="email"
            required
            autoComplete="email"
            placeholder="desk@sreenidhi.edu.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--gold)]"
          />
        </div>

        <div>
          <label htmlFor="desk-login-password" className="block text-sm font-medium text-[var(--text-primary)]">
            Password
          </label>
          <input
            id="desk-login-password"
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
          {submitting ? "Signing in..." : "Sign In to Desk"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-muted)]">
        Student or team leader?{" "}
        <Link href="/auth/login" className="font-medium text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
          Go to Participant Login
        </Link>
      </p>
    </div>
  );
}
