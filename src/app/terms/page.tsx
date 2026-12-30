import Link from "next/link";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";

export const metadata = {
  title: "Terms & Conditions | NavaSrushti'27",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-text)]">
          Event Governance
        </p>
        <h1
          id="main-content"
          tabIndex={-1}
          className="font-brand mt-2 text-4xl font-semibold text-[var(--gold)]"
        >
          Terms &amp; Conditions
        </h1>
        <p className="mt-4 text-sm text-[var(--text-muted)]">
          NavaSrushti&apos;27 &middot; Sreenidhi Institute of Science and Technology (SNIST), Hyderabad
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              1. Registration &amp; Eligibility
            </h2>
            <p className="mt-2">
              Participants must provide accurate academic, contact, and team
              details during registration. Event-specific eligibility (such as
              SNIST-only rules for the Ideathon or open inter-college rules for
              the 36-Hour National Hackathon) applies as published on the event
              page.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              2. Payments &amp; Team Confirmation
            </h2>
            <p className="mt-2">
              For paid events, a team is confirmed only after server-side
              payment verification. Registration fees and deadlines are governed
              by the official event configuration.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              3. Code of Conduct &amp; Submissions
            </h2>
            <p className="mt-2">
              [PLACEHOLDER: Add final SNIST code of conduct, plagiarism/original
              work rules, disqualification grounds, and intellectual property
              terms approved by the organising committee.]
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              4. Changes &amp; Governing Rules
            </h2>
            <p className="mt-2">
              [PLACEHOLDER: Add schedule-change notice terms, liability
              disclaimer, and jurisdiction details.]
            </p>
          </section>
        </div>

        <div className="mt-10 flex flex-wrap gap-6 text-sm">
          <Link href="/" className="text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            &larr; Back to NavaSrushti&apos;27
          </Link>
          <Link href="/refund-policy" className="text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            Refund Policy
          </Link>
          <Link href="/contact" className="text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            Contact Us
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
