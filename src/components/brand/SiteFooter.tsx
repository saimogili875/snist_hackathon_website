import Link from "next/link";
import { Mail, Phone } from "lucide-react";

export function SiteFooter() {
  return (
    <footer
      id="contact"
      className="scroll-mt-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <p className="font-brand text-2xl font-semibold text-[var(--gold)]">
              NavaSrushti&apos;27
            </p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Where Ideas Take Root. Organised by the Departments of CSE, Cyber
              Security and IT at Sreenidhi Institute of Science and Technology
              (SNIST), Hyderabad.
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">
              Events (IST)
            </h2>
            <ol className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
              <li>1. Podcast &amp; Launch — 29 Jan 2027</li>
              <li>2. Ideathon — 19 Feb 2027</li>
              <li>3. 36-Hour National Hackathon — 27–28 Feb 2027</li>
            </ol>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">
              Help Desk
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-[var(--gold)]" aria-hidden="true" />
                <a href="tel:+919441714975" className="hover:text-[var(--gold-bright)]">
                  9441714975
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 shrink-0 text-[var(--gold)]" aria-hidden="true" />
                <a
                  href="mailto:navasrushti@sreenidhi.edu.in"
                  className="hover:text-[var(--gold-bright)]"
                >
                  navasrushti@sreenidhi.edu.in
                </a>
              </li>
              <li className="pt-2 flex flex-wrap items-center gap-4">
                <Link href="/privacy" className="underline underline-offset-4 hover:text-[var(--gold-bright)]">
                  Privacy Notice &amp; DPDP Consent
                </Link>
                <Link href="/terms" className="underline underline-offset-4 hover:text-[var(--gold-bright)]">
                  Terms &amp; Conditions
                </Link>
                <Link href="/refund-policy" className="underline underline-offset-4 hover:text-[var(--gold-bright)]">
                  Refund Policy
                </Link>
                <Link href="/contact" className="underline underline-offset-4 hover:text-[var(--gold-bright)]">
                  Contact Us
                </Link>
                <Link href="/admin/login" className="underline underline-offset-4 hover:text-[var(--gold-bright)]">
                  Admin Login
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-[var(--border-subtle)] pt-6 text-xs text-[var(--text-muted)]">
          &copy; 2027 NavaSrushti&apos;27, SNIST Hyderabad. All times displayed in
          Asia/Kolkata (IST).
        </div>
      </div>
    </footer>
  );
}
