import Link from "next/link";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";

export const metadata = {
  title: "Privacy Notice | NavaSrushti'27",
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-text)]">
          DPDP Act Notice
        </p>
        <h1
          id="main-content"
          tabIndex={-1}
          className="font-brand mt-2 text-4xl font-semibold text-[var(--gold)]"
        >
          Privacy &amp; Consent
        </h1>
        <p className="mt-4 text-sm text-[var(--text-muted)]">
          Policy version: 2026-12-v1 &middot; Scheduled post-event deletion:
          configured in admin settings (placeholder: 30 Apr 2027).
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              Data We Collect
            </h2>
            <p className="mt-2">
              Only the fields required to run NavaSrushti&apos;27: team name and
              for each member, name, phone number (stored in E.164 format),
              college, academic year, roll number, and email address. Passwords
              and OTP codes are stored strictly as cryptographic hashes.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              Consent &amp; Communications
            </h2>
            <p className="mt-2">
              Registration and communication consents are recorded with
              timestamps and policy version. WhatsApp reminders are sent only
              through the official WhatsApp Business Cloud API with recorded
              opt-in. You may withdraw WhatsApp consent at any time via your
              dashboard or by replying STOP.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              Security &amp; Retention
            </h2>
            <p className="mt-2">
              QR codes contain only opaque signed tokens — never personal
              details. For paid events, we also store the submitted 12-digit
              UPI UTR reference number and payment screenshot solely for payment
              verification; screenshots are stored in private database storage
              and accessible only to the submitting team and Super Admins.
              Personal data and payment screenshots are scheduled for deletion
              after the event closes, while minimal UTR and audit records may be
              retained briefly for accounting and security compliance.
            </p>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              Contact &amp; Grievance Requests
            </h2>
            <p className="mt-2">
              For correction, opt-out, or deletion requests, contact{" "}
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

        <div className="mt-10">
          <Link href="/" className="text-sm text-[var(--gold)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            &larr; Back to NavaSrushti&apos;27
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
