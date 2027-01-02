import Link from "next/link";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";

export const metadata = {
  title: "Contact Us | NavaSrushti'27",
};

export default function ContactPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-text)]">
          Help Desk
        </p>
        <h1
          id="main-content"
          tabIndex={-1}
          className="font-brand mt-2 text-4xl font-semibold text-[var(--gold)]"
        >
          Contact NavaSrushti&apos;27
        </h1>
        <p className="mt-4 text-sm text-[var(--text-secondary)]">
          Organised by the Departments of CSE, Cyber Security &amp; IT, SNIST Hyderabad
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              Official Support Channels
            </h2>
            <ul className="mt-2 space-y-2">
              <li>
                WhatsApp Support (Satish Reddy):{" "}
                <a
                  href="https://wa.me/919441714975"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--gold)] underline underline-offset-4"
                >
                  +91 9441714975 (Chat on WhatsApp)
                </a>
              </li>
              <li>
                Phone:{" "}
                <a href="tel:+919441714975" className="text-[var(--gold)] underline underline-offset-4">
                  9441714975
                </a>
              </li>
              <li>
                Email:{" "}
                <a href="mailto:navasrushti@sreenidhi.edu.in" className="text-[var(--gold)] underline underline-offset-4">
                  navasrushti@sreenidhi.edu.in
                </a>
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-brand text-xl font-semibold text-[var(--text-primary)]">
              Venue
            </h2>
            <p className="mt-2">
              Sreenidhi Institute of Science and Technology (SNIST), Yamnampet,
              Ghatkesar, Hyderabad, Telangana.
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
          <Link href="/refund-policy" className="text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--gold-bright)]">
            Refund Policy
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
