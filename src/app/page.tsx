import Link from "next/link";
import { ArrowRight, CalendarDays, Compass, Cpu, MapPin, Mic } from "lucide-react";
import { CircuitTreeEmblem } from "@/components/brand/CircuitTreeEmblem";
import { HodsSection, OrganisersBookStack } from "@/components/auth/OrganisersPhotoPanel";
import { SiteHeader } from "@/components/brand/SiteHeader";
import { SiteFooter } from "@/components/brand/SiteFooter";

// Strictly ordered per SPEC.md: Podcast, Ideathon, Hackathon.
const EVENTS = [
  {
    order: "01",
    name: "Podcast & Launch",
    date: "29 Jan 2027",
    eligibilityBadge: "Only for SNIST Students",
    format: "Keynote & Live Conversations",
    facts: ["Free • Solo Registration", "Venue: SNIST Hyderabad"],
    summary:
      "The official launch of NavaSrushti'27 — setting the stage for Where Ideas Take Root with alumni builders, researchers, and mentors.",
    accentBorder: "border-[#7A2E3A]",
    accentText: "text-[#D4828E]",
    accentBar: "bg-[#7A2E3A]",
    statusLabel: "Launch Edition",
    icon: Mic,
    ctaHref: "/auth/register?event=podcast",
    ctaLabel: "Register for Podcast",
  },
  {
    order: "02",
    name: "Ideathon",
    date: "19 Feb 2027",
    eligibilityBadge: "Only for SNIST Students",
    format: "Pitch, Deck & Prototype",
    facts: [
      "Team Size: 2–4 Members",
      "Registration Fee: ₹199 Per Team",
      "Venue: SNIST Hyderabad",
    ],
    summary:
      "Bring sharp problem framing, structured decks, and early prototypes. Separate team registration, tracks, schedule, and dashboard.",
    accentBorder: "border-[#3B7A75]",
    accentText: "text-[#72B5AF]",
    accentBar: "bg-[#3B7A75]",
    statusLabel: "Team Event",
    icon: Compass,
    ctaHref: "/auth/register?event=ideathon",
    ctaLabel: "Register for Ideathon",
  },
  {
    order: "03",
    name: "36-Hour National Hackathon",
    date: "27–28 Feb 2027",
    eligibilityBadge: null,
    format: "Inter-College Competition",
    facts: [
      "Team Size: 2–4 Members",
      "Registration Fee: ₹1,999 Per Team",
      "Prize Pool: ₹1,00,000",
      "3 Meals Included • Internet & Power Sockets Provided",
      "Venue: SNIST Hyderabad",
    ],
    summary:
      "Thirty-six hours of focused building with mentor checkpoints, hall allotments, live announcements, meal coupons, and demo evaluations.",
    accentBorder: "border-[#B58E38]",
    accentText: "text-[#DCB865]",
    accentBar: "bg-[#B58E38]",
    statusLabel: "Flagship Event",
    icon: Cpu,
    ctaHref: "/auth/register?event=hackathon",
    ctaLabel: "Register for Hackathon",
  },
] as const;

const THEMES = [
  {
    number: "01",
    title: "AI Agents for Bharat",
    description:
      "Autonomous, multilingual, and practical AI systems designed for real Indian workflows, public services, and campuses.",
    barColor: "bg-[#3B7A75]",
    labelColor: "text-[#72B5AF]",
  },
  {
    number: "02",
    title: "Cyber Safety",
    description:
      "Practical defenses against scams, deepfakes, phishing, and infrastructure threats with strong privacy foundations.",
    barColor: "bg-[#7A2E3A]",
    labelColor: "text-[#D4828E]",
  },
  {
    number: "03",
    title: "Smart Campus/City",
    description:
      "Sustainable mobility, energy intelligence, civic operations, and responsive student services for campuses and cities.",
    barColor: "bg-[#3D6E52]",
    labelColor: "text-[#7AB894]",
  },
  {
    number: "04",
    title: "Health & Accessibility",
    description:
      "Assistive tools, inclusive interfaces, and healthcare workflows built to expand dignity and access.",
    barColor: "bg-[#B86135]",
    labelColor: "text-[#DF9168]",
  },
  {
    number: "05",
    title: "Open Innovation",
    description:
      "An original problem worth solving — judged on clarity of insight, engineering rigor, and working execution.",
    barColor: "bg-[#B58E38]",
    labelColor: "text-[#DCB865]",
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)]">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-[var(--border-subtle)] px-5 pb-20 pt-14 sm:px-8 sm:pb-24 sm:pt-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.25fr_0.75fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--mustard-text)]">
                SNIST Hyderabad &middot; CSE, IT &amp; CS
              </p>

              <h1
                id="main-content"
                tabIndex={-1}
                className="font-brand mt-4 text-5xl font-semibold leading-[1.08] tracking-tight text-[var(--gold)] sm:text-6xl lg:text-7xl"
              >
                NavaSrushti&apos;27
              </h1>

              <p className="font-brand mt-4 text-2xl italic text-[var(--text-primary)] sm:text-3xl">
                Where Ideas Take Root
              </p>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
                A national collegiate series uniting thinkers, defenders, and
                builders across a live launch podcast, a focused ideathon, and
                a 36-hour hackathon on the SNIST campus.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  href="/auth/register"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-6 text-sm font-semibold text-black transition-colors hover:bg-[var(--gold-bright)]"
                >
                  Register Your Team
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/auth/login"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-[var(--border-default)] px-6 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
                >
                  Participant Login
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
                  29 Jan &ndash; 28 Feb 2027 (IST)
                </span>
                <span className="inline-flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
                  Yamnampet, Ghatkesar, Hyderabad
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center">
              <div className="editorial-card flex flex-col items-center rounded-sm border border-[var(--border-gold)] bg-black p-6 sm:p-8">
                <CircuitTreeEmblem variant="full" className="h-72 w-60 sm:h-80 sm:w-64" />
                <div className="mt-5 h-px w-24 bg-[var(--border-gold)]" aria-hidden="true" />
                <p className="mt-3 text-center text-xs uppercase tracking-[0.2em] text-[var(--text-muted)]">
                  Official Emblem &middot; 2027 Edition
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Events — strictly ordered Podcast, Ideathon, Hackathon */}
        <section id="events" className="scroll-mt-20 border-b border-[var(--border-subtle)] px-5 py-20 sm:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--teal-text)]">
                The Series
              </p>
              <h2 className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
                Three Chapters, One Campus
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                Follow the journey from launch conversations to pitched concepts
                and working prototypes. Ideathon and Hackathon maintain separate
                registrations and dashboards.
              </p>
            </div>

            <ol className="mt-10 grid gap-6 lg:grid-cols-3">
              {EVENTS.map((ev) => {
                const Icon = ev.icon;
                return (
                  <li
                    key={ev.order}
                    className={`editorial-card flex flex-col rounded-sm border ${ev.accentBorder} bg-[var(--bg-surface)]`}
                  >
                    <div className={`h-1 w-full ${ev.accentBar}`} aria-hidden="true" />
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] ${ev.accentText}`}>
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {ev.statusLabel}
                        </span>
                        <span className="font-brand text-lg text-[var(--text-muted)]">
                          {ev.order}
                        </span>
                      </div>

                      <h3 className="font-brand mt-4 text-2xl font-semibold text-[var(--text-primary)]">
                        {ev.name}
                      </h3>
                      <p className="mt-1.5 text-sm font-medium text-[var(--gold-bright)]">
                        {ev.date}
                      </p>
                      {"eligibilityBadge" in ev && ev.eligibilityBadge ? (
                        <div className="mt-2.5">
                          <span className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--teal)] bg-[#3B7A75]/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--teal-text)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal-text)]" aria-hidden="true" />
                            {ev.eligibilityBadge}
                          </span>
                        </div>
                      ) : null}
                      <p className="mt-2 text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        {ev.format}
                      </p>

                      <ul className="mt-3 space-y-1 text-xs text-[var(--text-primary)]">
                        {ev.facts.map((fact) => (
                          <li key={fact}>&bull; {fact}</li>
                        ))}
                      </ul>

                      <p className="mt-4 flex-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                        {ev.summary}
                      </p>

                      {ev.ctaHref && ev.ctaLabel ? (
                        <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
                          <Link
                            href={ev.ctaHref}
                            className="inline-flex min-h-[36px] items-center gap-2 text-sm font-medium text-[var(--gold)] hover:text-[var(--gold-bright)]"
                          >
                            {ev.ctaLabel}
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Guided by our HODs */}
        <HodsSection />

        {/* Themes */}
        <section id="themes" className="scroll-mt-20 border-b border-[var(--border-subtle)] px-5 py-20 sm:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--burnt-orange-text)]">
                Problem Themes
              </p>
              <h2 className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
                Five Tracks for Builders
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                Hackathon teams select and lock a problem statement inside their
                dashboard once confirmed. Track capacities are enforced live on
                the server.
              </p>
            </div>

            <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {THEMES.map((theme) => (
                <li
                  key={theme.number}
                  className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 transition-colors hover:border-[var(--border-gold)]"
                >
                  <div className="flex items-center gap-3">
                    <span className={`h-2.5 w-2.5 rounded-full ${theme.barColor}`} aria-hidden="true" />
                    <span className={`text-xs font-semibold uppercase tracking-[0.16em] ${theme.labelColor}`}>
                      Track {theme.number}
                    </span>
                  </div>
                  <h3 className="font-brand mt-3 text-xl font-semibold text-[var(--text-primary)]">
                    {theme.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {theme.description}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Organising Heads — 9:16 Book Pages Stack */}
        <OrganisersBookStack />

        {/* Venue & Frequently Asked Questions */}
        <section id="faq" className="scroll-mt-20 border-t border-[var(--border-subtle)] px-5 py-16 sm:px-8">
          <div className="mx-auto max-w-6xl grid gap-10 lg:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--teal-text)]">
                Venue &amp; Reporting
              </p>
              <h2 className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)]">
                SNIST Campus, Hyderabad
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                All NavaSrushti&apos;27 chapters take place at Sreenidhi Institute of
                Science and Technology (SNIST), Yamnampet, Ghatkesar, Hyderabad,
                Telangana.
              </p>
              <ul className="mt-4 space-y-2 text-sm text-[var(--text-secondary)]">
                <li>&bull; <strong className="text-[var(--text-primary)]">Podcast &amp; Launch:</strong> 29 January 2027 (Only for SNIST Students)</li>
                <li>&bull; <strong className="text-[var(--text-primary)]">Ideathon:</strong> 19 February 2027 (Only for SNIST Students &middot; ₹199 Per Team)</li>
                <li>&bull; <strong className="text-[var(--text-primary)]">36-Hour National Hackathon:</strong> 27–28 February 2027 (Inter-College &middot; ₹1,999 Per Team &middot; ₹1,00,000 Prize Pool &middot; 3 Meals, Internet &amp; Power Sockets)</li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--mustard-text)]">
                FAQ
              </p>
              <h2 className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)]">
                Key Questions
              </h2>
              <dl className="mt-4 space-y-4 text-sm">
                <div>
                  <dt className="font-semibold text-[var(--text-primary)]">Who can join each event?</dt>
                  <dd className="mt-1 text-[var(--text-secondary)]">
                    Podcast &amp; Launch and Ideathon are exclusively for SNIST students. The 36-Hour National Hackathon is open to inter-college teams of 2–4 members.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[var(--text-primary)]">How is payment verified?</dt>
                  <dd className="mt-1 text-[var(--text-secondary)]">
                    After saving your team, scan the UPI QR, upload your payment screenshot (or click Verify My Payment to send it on WhatsApp to 9441714975), and our organising team confirms your team after checking the bank statement.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-[var(--text-primary)]">Where do I view schedules, tracks, and QR codes?</dt>
                  <dd className="mt-1 text-[var(--text-secondary)]">
                    Sign in at Participant Login to access your event dashboard with team QR, food coupon QR (once confirmed), problem selection, and live schedule.
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
