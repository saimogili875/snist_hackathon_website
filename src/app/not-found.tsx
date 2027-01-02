import Link from "next/link";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 py-20 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--mustard-text)]">
          404 &middot; Page Not Found
        </p>
        <h1
          id="main-content"
          tabIndex={-1}
          className="font-brand mt-3 text-4xl font-semibold text-[var(--gold)]"
        >
          We couldn&apos;t find that page
        </h1>
        <p className="mt-3 text-sm text-[var(--text-secondary)]">
          The page you requested does not exist or has moved. Return to the
          NavaSrushti&apos;27 homepage or register your team.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[42px] items-center rounded-sm border border-[var(--border-default)] px-5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--gold)]"
          >
            Back to Home
          </Link>
          <Link
            href="/auth/register"
            className="inline-flex min-h-[42px] items-center rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)]"
          >
            Register Team
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
