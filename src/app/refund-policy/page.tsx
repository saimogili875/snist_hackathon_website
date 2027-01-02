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
              [PLACEHOLDER: Specify whether registration fees are non-refundable
              or refundable within a defined cutoff window (e.g., X days before
              the event) and any applicable gateway deductions.]
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              2. Duplicate or Failed Transactions
            </h2>
            <p className="mt-2">
              [PLACEHOLDER: Specify how duplicate UPI transfers or
              unmatched/rejected UTR submissions are verified against the bank
              statement and refunded (e.g., within X business days to the
              sender&apos;s UPI account).]
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              3. Event Cancellation or Rescheduling
            </h2>
            <p className="mt-2">
              [PLACEHOLDER: Specify the refund/credit policy if an event is
              cancelled or rescheduled by the organisers.]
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
