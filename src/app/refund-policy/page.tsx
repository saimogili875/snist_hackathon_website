import Link from "next/link";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";

export const metadata = {
  title: "Refund Policy | NavaSrushti'27",
};

export default function RefundPolicyPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-text)]">
          Payments &amp; Cancellations
        </p>
        <h1
          id="main-content"
          tabIndex={-1}
          className="font-brand mt-2 text-4xl font-semibold text-[var(--gold)]"
        >
          Refund &amp; Cancellation Policy
        </h1>
        <p className="mt-4 text-sm text-[var(--text-muted)]">
          NavaSrushti&apos;27 &middot; SNIST Hyderabad
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              1. Registration Fee Refunds
            </h2>
            <p className="mt-2">
              Registration fees (₹1,999 per team for the 36-Hour National
              Hackathon and ₹199 per team for the Ideathon; Podcast &amp; Launch
              is free) are non-refundable once a team&apos;s UPI payment is
              verified and confirmed against the official bank statement, except
              in the cases described below.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              2. Duplicate or Unmatched Transactions
            </h2>
            <p className="mt-2">
              If a participant accidentally completes a duplicate UPI transfer
              or submits an unmatched/rejected UTR, the organising team verifies
              the transaction against the official bank statement. Verified
              duplicate or excess amounts are refunded to the original
              sender&apos;s UPI account within 7–10 business days.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              3. Event Cancellation or Rescheduling
            </h2>
            <p className="mt-2">
              If an event is cancelled by the organisers, verified registration
              fees will be refunded in full to the original payment source
              within 10–14 business days. If an event is rescheduled, confirmed
              registrations automatically carry over to the updated date.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              4. Requesting Support
            </h2>
            <p className="mt-2">
              For payment or refund queries, share your Team ID and 12-digit
              UPI UTR / Reference Number with{" "}
              <a href="mailto:navasrushti@sreenidhi.edu.in" className="text-[var(--gold)] underline underline-offset-4">
                navasrushti@sreenidhi.edu.in
              </a>{" "}
              or call{" "}
              <a href="tel:+919441714975" className="text-[var(--gold)] underline underline-offset-4">
                9441714975
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-10 flex flex-wrap gap-6 text-sm">
          <Link href="/" className="text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            &larr; Back to NavaSrushti&apos;27
          </Link>
          <Link href="/terms" className="text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            Terms &amp; Conditions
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
