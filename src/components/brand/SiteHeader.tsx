import Link from "next/link";
import { CircuitTreeEmblem } from "@/components/brand/CircuitTreeEmblem";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-black/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link href="/" className="flex items-center gap-3 rounded-sm">
          <CircuitTreeEmblem className="h-9 w-9 shrink-0" decorative />
          <div className="leading-tight">
            <span className="font-brand block text-xl font-semibold tracking-wide text-[var(--gold)]">
              NavaSrushti&apos;27
            </span>
            <span className="block text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
              SNIST Hyderabad
            </span>
          </div>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-6 text-sm md:flex">
          <Link href="/#events" className="text-[var(--text-secondary)] transition-colors hover:text-[var(--gold-bright)]">
            Events
          </Link>
          <Link href="/#themes" className="text-[var(--text-secondary)] transition-colors hover:text-[var(--gold-bright)]">
            Themes
          </Link>
          <Link href="/#contact" className="text-[var(--text-secondary)] transition-colors hover:text-[var(--gold-bright)]">
            Help
          </Link>
          <Link href="/privacy" className="text-[var(--text-secondary)] transition-colors hover:text-[var(--gold-bright)]">
            Privacy
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/auth/login"
            className="inline-flex min-h-[38px] items-center rounded-sm border border-[var(--border-default)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
          >
            Login
          </Link>
          <Link
            href="/auth/register"
            className="inline-flex min-h-[38px] items-center rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-4 text-sm font-semibold text-black transition-colors hover:bg-[var(--gold-bright)]"
          >
            Register
          </Link>
        </div>
      </div>
    </header>
  );
}
