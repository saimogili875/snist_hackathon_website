import "dotenv/config";
import { PrismaClient, EventType, UserRole, NotificationChannel, TemplateApprovalStatus } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const prisma = new PrismaClient();

const ARGON2_OPTIONS = {
  algorithm: 2, // Argon2id
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
} as const;

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

async function seedEvents() {
  const communityUrlPlaceholder =
    process.env.SEED_WHATSAPP_COMMUNITY_PLACEHOLDER ??
    "https://chat.whatsapp.com/REPLACE_ME_PLACEHOLDER";

  // All timestamps stored in UTC.
  // Event dates in Asia/Kolkata (UTC+05:30):
  // - Podcast & Launch: 29 Jan 2027
  // - Ideathon: 19 Feb 2027
  // - 36-Hour National Hackathon: 27-28 Feb 2027
  const eventsData = [
    {
      type: EventType.PODCAST,
      name: "Podcast & Launch",
      slug: "podcast",
      codePrefix: "NS27-PC",
      displayOrder: 1,
      feePaise: intFromEnv("SEED_PODCAST_FEE_PAISE", process.env.NODE_ENV === "test" ? 100 : 0),
      currency: "INR",
      minTeamSize: 1,
      maxTeamSize: 1,
      registrationOpen:
        process.env.SEED_PODCAST_REGISTRATION_OPEN === "true" ||
        process.env.NODE_ENV === "test", // Informational/launch event by default in production; enabled for test DB
      registrationDeadline: new Date("2027-01-28T18:29:59.000Z"), // 28 Jan 2027 23:59:59 IST
      startsAt: new Date("2027-01-29T04:30:00.000Z"), // 29 Jan 2027 10:00 IST
      endsAt: new Date("2027-01-29T07:30:00.000Z"), // 29 Jan 2027 13:00 IST
      whatsappCommunityUrl: null,
    },
    {
      type: EventType.IDEATHON,
      name: "Ideathon",
      slug: "ideathon",
      codePrefix: "NS27-ID",
      displayOrder: 2,
      feePaise: intFromEnv("SEED_IDEATHON_FEE_PAISE", 50000), // Placeholder: Rs 500
      currency: "INR",
      minTeamSize: 2,
      maxTeamSize: 4,
      registrationOpen: true,
      registrationDeadline: new Date("2027-02-15T18:29:59.000Z"), // 15 Feb 2027 23:59:59 IST
      startsAt: new Date("2027-02-19T03:30:00.000Z"), // 19 Feb 2027 09:00 IST
      endsAt: new Date("2027-02-19T12:30:00.000Z"), // 19 Feb 2027 18:00 IST
      whatsappCommunityUrl: communityUrlPlaceholder,
    },
    {
      type: EventType.HACKATHON,
      name: "36-Hour National Hackathon",
      slug: "hackathon",
      codePrefix: "NS27-HK",
      displayOrder: 3,
      feePaise: intFromEnv("SEED_HACKATHON_FEE_PAISE", 0), // Free for now (placeholder)
      currency: "INR",
      minTeamSize: 2,
      maxTeamSize: 4,
      registrationOpen: true,
      registrationDeadline: new Date("2027-02-22T18:29:59.000Z"), // 22 Feb 2027 23:59:59 IST
      startsAt: new Date("2027-02-27T03:30:00.000Z"), // 27 Feb 2027 09:00 IST
      endsAt: new Date("2027-02-28T15:30:00.000Z"), // 28 Feb 2027 21:00 IST (36 hours)
      whatsappCommunityUrl: communityUrlPlaceholder,
    },
  ];

  const events: Record<EventType, { id: string }> = {} as Record<EventType, { id: string }>;

  for (const data of eventsData) {
    const ev = await prisma.event.upsert({
      where: { type: data.type },
      update: {
        name: data.name,
        slug: data.slug,
        displayOrder: data.displayOrder,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
      },
      create: data,
      select: { id: true, type: true },
    });

    await prisma.eventCodeCounter.upsert({
      where: { eventId: ev.id },
      update: {},
      create: { eventId: ev.id, lastValue: 0 },
    });

    events[ev.type] = ev;
  }

  return events;
}

async function seedProblemStatements(hackathonEventId: string, ideathonEventId: string) {
  const hackathonThemes = [
    {
      code: "HK-01",
      track: "AI Agents for Bharat",
      title: "AI Agents for Bharat",
      description:
        "Design autonomous, multilingual, or low-bandwidth AI agents solving real workflows for Indian citizens, campuses, MSMEs, or public services.",
      teamLimit: 25,
      displayOrder: 1,
    },
    {
      code: "HK-02",
      track: "Cyber Safety",
      title: "Cyber Safety",
      description:
        "Build resilient defenses, threat detection tools, privacy-preserving systems, or scam-prevention utilities for individuals and institutions.",
      teamLimit: 25,
      displayOrder: 2,
    },
    {
      code: "HK-03",
      track: "Smart Campus/City",
      title: "Smart Campus/City",
      description:
        "Reimagine campus operations, urban mobility, energy optimization, waste management, or civic responsiveness with practical software and hardware.",
      teamLimit: 25,
      displayOrder: 3,
    },
    {
      code: "HK-04",
      track: "Health & Accessibility",
      title: "Health & Accessibility",
      description:
        "Create assistive technologies, triage aids, accessible interfaces, or wellness platforms that meaningfully expand inclusion and care.",
      teamLimit: 25,
      displayOrder: 4,
    },
    {
      code: "HK-05",
      track: "Open Innovation",
      title: "Open Innovation",
      description:
        "Bring an original problem worth solving. Present clear validation, thoughtful engineering, and a working demo within 36 hours.",
      teamLimit: 30,
      displayOrder: 5,
    },
  ];

  for (const ps of hackathonThemes) {
    await prisma.problemStatement.upsert({
      where: { eventId_code: { eventId: hackathonEventId, code: ps.code } },
      update: {
        track: ps.track,
        title: ps.title,
        description: ps.description,
        displayOrder: ps.displayOrder,
      },
      create: { ...ps, eventId: hackathonEventId, isPublished: true },
    });
  }

  const ideathonTracks = [
    {
      code: "ID-01",
      track: "AI Agents for Bharat",
      title: "Grassroots Automation Pitch",
      description: "Pitch a practical AI agent concept rooted in local Indian languages or rural-urban workflows.",
      teamLimit: null,
      displayOrder: 1,
    },
    {
      code: "ID-02",
      track: "Cyber Safety",
      title: "Digital Trust & Resilience",
      description: "Propose a clear blueprint to prevent phishing, deepfakes, or campus cyber incidents.",
      teamLimit: null,
      displayOrder: 2,
    },
    {
      code: "ID-03",
      track: "Smart Campus/City",
      title: "Sustainable Campus Blueprint",
      description: "Design an implementable idea for smarter energy, transit, or student services at SNIST and beyond.",
      teamLimit: null,
      displayOrder: 3,
    },
    {
      code: "ID-04",
      track: "Health & Accessibility",
      title: "Inclusive Futures",
      description: "Propose human-centered solutions lowering barriers in healthcare, education, or daily accessibility.",
      teamLimit: null,
      displayOrder: 4,
    },
    {
      code: "ID-05",
      track: "Open Innovation",
      title: "Wildcard Concept",
      description: "Any bold, grounded idea where strong problem framing and feasibility stand out.",
      teamLimit: null,
      displayOrder: 5,
    },
  ];

  for (const ps of ideathonTracks) {
    await prisma.problemStatement.upsert({
      where: { eventId_code: { eventId: ideathonEventId, code: ps.code } },
      update: {
        track: ps.track,
        title: ps.title,
        description: ps.description,
        displayOrder: ps.displayOrder,
      },
      create: { ...ps, eventId: ideathonEventId, isPublished: true },
    });
  }
}

async function seedScheduleAndFlags(events: Record<EventType, { id: string }>) {
  // Feature flags ("Coming Soon" admin toggles stored in DB)
  const flags = [
    {
      key: "hackathon.desk_qr",
      eventId: events[EventType.HACKATHON].id,
      label: "Registration Desk Team QR",
      isEnabled: false,
      comingSoonMessage: "Registration Desk Team QR will be enabled closer to check-in.",
    },
    {
      key: "hackathon.countdown_checkpoints",
      eventId: events[EventType.HACKATHON].id,
      label: "Hackathon Countdown Checkpoints",
      isEnabled: false,
      comingSoonMessage: "Live milestone timers will unlock closer to kickoff on 27 Feb 2027.",
    },
    {
      key: "hackathon.live_announcements",
      eventId: events[EventType.HACKATHON].id,
      label: "Hackathon Live Announcements",
      isEnabled: false,
      comingSoonMessage: "Live event-day announcements will appear here once the hackathon begins.",
    },
    {
      key: "hackathon.certificate",
      eventId: events[EventType.HACKATHON].id,
      label: "Hackathon Certificate",
      isEnabled: false,
      comingSoonMessage: "Certificates will be released after the closing ceremony.",
    },
    {
      key: "hackathon.feedback",
      eventId: events[EventType.HACKATHON].id,
      label: "Hackathon Feedback",
      isEnabled: false,
      comingSoonMessage: "The feedback form will open at the end of the 36-hour hackathon.",
    },
    {
      key: "ideathon.announcements",
      eventId: events[EventType.IDEATHON].id,
      label: "Ideathon Announcements",
      isEnabled: false,
      comingSoonMessage: "Event-day updates for Ideathon teams will appear here.",
    },
    {
      key: "ideathon.certificate",
      eventId: events[EventType.IDEATHON].id,
      label: "Ideathon Certificate",
      isEnabled: false,
      comingSoonMessage: "Participation certificates will unlock after evaluation.",
    },
    {
      key: "ideathon.feedback",
      eventId: events[EventType.IDEATHON].id,
      label: "Ideathon Feedback",
      isEnabled: false,
      comingSoonMessage: "Feedback opens once pitches conclude on 19 Feb 2027.",
    },
  ];

  for (const flag of flags) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      update: { label: flag.label, comingSoonMessage: flag.comingSoonMessage },
      create: flag,
    });
  }

  // Schedule placeholders (idempotent by checking existing count per event)
  const scheduleDefs: Array<{
    eventId: string;
    title: string;
    description: string;
    startsAt: Date;
    endsAt: Date;
    location: string;
    category: string;
    displayOrder: number;
  }> = [
    {
      eventId: events[EventType.PODCAST].id,
      title: "Opening & Theme Reveal",
      description: "Official launch of NavaSrushti'27 — Where Ideas Take Root.",
      startsAt: new Date("2027-01-29T04:30:00.000Z"),
      endsAt: new Date("2027-01-29T05:30:00.000Z"),
      location: "SNIST Auditorium (Placeholder)",
      category: "Launch",
      displayOrder: 1,
    },
    {
      eventId: events[EventType.PODCAST].id,
      title: "Live Podcast Session",
      description: "Conversations with builders, researchers, and alumni founders.",
      startsAt: new Date("2027-01-29T05:30:00.000Z"),
      endsAt: new Date("2027-01-29T07:30:00.000Z"),
      location: "SNIST Auditorium (Placeholder)",
      category: "Podcast",
      displayOrder: 2,
    },
    {
      eventId: events[EventType.IDEATHON].id,
      title: "Team Check-in & Briefing",
      description: "Registration desk verification and track briefing.",
      startsAt: new Date("2027-02-19T03:30:00.000Z"),
      endsAt: new Date("2027-02-19T04:30:00.000Z"),
      location: "Main Block (Placeholder)",
      category: "Check-in",
      displayOrder: 1,
    },
    {
      eventId: events[EventType.IDEATHON].id,
      title: "Pitch Rounds & Prototype Showcase",
      description: "Teams present ideas, slide decks, and early prototypes to judges.",
      startsAt: new Date("2027-02-19T05:00:00.000Z"),
      endsAt: new Date("2027-02-19T12:00:00.000Z"),
      location: "Seminar Halls (Placeholder)",
      category: "Pitching",
      displayOrder: 2,
    },
    {
      eventId: events[EventType.HACKATHON].id,
      title: "Registration & Opening Ceremony",
      description: "Desk check-in, QR verification, hall allotment, and kickoff.",
      startsAt: new Date("2027-02-27T02:30:00.000Z"),
      endsAt: new Date("2027-02-27T03:30:00.000Z"),
      location: "SNIST Main Auditorium (Placeholder)",
      category: "Opening",
      displayOrder: 1,
    },
    {
      eventId: events[EventType.HACKATHON].id,
      title: "36-Hour Build Sprint Begins",
      description: "Hacking begins across allotted halls with mentor checkpoints.",
      startsAt: new Date("2027-02-27T03:30:00.000Z"),
      endsAt: new Date("2027-02-28T15:30:00.000Z"),
      location: "Hacking Halls (Placeholder)",
      category: "Sprint",
      displayOrder: 2,
    },
  ];

  for (const evType of [EventType.PODCAST, EventType.IDEATHON, EventType.HACKATHON]) {
    const existing = await prisma.scheduleItem.count({ where: { eventId: events[evType].id } });
    if (existing === 0) {
      await prisma.scheduleItem.createMany({
        data: scheduleDefs.filter((item) => item.eventId === events[evType].id),
      });
    }
  }

  // Meals (Hackathon placeholder meals for food coupons)
  const meals = [
    { code: "HK-DAY1-LUNCH", name: "Day 1 Lunch", startsAt: new Date("2027-02-27T07:00:00.000Z"), endsAt: new Date("2027-02-27T09:00:00.000Z"), displayOrder: 1 },
    { code: "HK-DAY1-SNACKS", name: "Day 1 Evening Snacks", startsAt: new Date("2027-02-27T11:30:00.000Z"), endsAt: new Date("2027-02-27T13:00:00.000Z"), displayOrder: 2 },
    { code: "HK-DAY1-DINNER", name: "Day 1 Dinner", startsAt: new Date("2027-02-27T14:30:00.000Z"), endsAt: new Date("2027-02-27T16:30:00.000Z"), displayOrder: 3 },
    { code: "HK-DAY2-BREAKFAST", name: "Day 2 Breakfast", startsAt: new Date("2027-02-28T02:30:00.000Z"), endsAt: new Date("2027-02-28T04:00:00.000Z"), displayOrder: 4 },
    { code: "HK-DAY2-LUNCH", name: "Day 2 Lunch", startsAt: new Date("2027-02-28T07:00:00.000Z"), endsAt: new Date("2027-02-28T09:00:00.000Z"), displayOrder: 5 },
  ];

  for (const meal of meals) {
    await prisma.meal.upsert({
      where: { code: meal.code },
      update: { name: meal.name, startsAt: meal.startsAt, endsAt: meal.endsAt, displayOrder: meal.displayOrder },
      create: { ...meal, eventId: events[EventType.HACKATHON].id, isActive: true },
    });
  }
}

async function seedSettingsRulesFaqsTemplates() {
  const settings = [
    { key: "help.phone", valueJson: process.env.SEED_HELP_PHONE ?? "9441714975", description: "Primary helpline phone number" },
    { key: "help.email", valueJson: process.env.SEED_HELP_EMAIL ?? "navasrushti@sreenidhi.edu.in", description: "Primary event email address" },
    { key: "chatbot.enabled", valueJson: true, description: "Toggle Grok Ask-a-Doubt assistant" },
    { key: "chatbot.daily_budget_usd", valueJson: 5, description: "Global daily spend cap in USD" },
    { key: "privacy.deletion_date", valueJson: process.env.SEED_DATA_DELETION_DATE ?? "2027-04-30", description: "Scheduled post-event personal data deletion date (DPDP)" },
    { key: "privacy.policy_version", valueJson: "2026-12-v1", description: "Current privacy notice version" },
    { key: "ask_doubt.intro", valueJson: "Ask anything about schedules, rules, or tracks. Unsure? Call 9441714975 or email navasrushti@sreenidhi.edu.in.", description: "Ask-a-Doubt banner copy" },
  ];

  for (const setting of settings) {
    await prisma.setting.upsert({
      where: { key: setting.key },
      update: { description: setting.description },
      create: setting,
    });
  }

  const rules = [
    {
      slug: "code-of-conduct",
      title: "Code of Conduct",
      bodyMarkdown:
        "All participants, mentors, volunteers, and guests must maintain a respectful, inclusive, and harassment-free environment. Any misconduct or plagiarism leads to immediate disqualification.",
      displayOrder: 1,
    },
    {
      slug: "eligibility-and-teams",
      title: "Eligibility & Team Integrity",
      bodyMarkdown:
        "Each email address may register in only one team per event. You may participate in both the Ideathon and the 36-Hour National Hackathon with separate team registrations. Registration is confirmed only after server-verified payment.",
      displayOrder: 2,
    },
    {
      slug: "original-work",
      title: "Original Work & Submissions",
      bodyMarkdown:
        "Hackathon builds must be created during the official 36-hour sprint. Open-source libraries and public APIs are permitted with proper attribution. Keep repositories and demos accessible to judges.",
      displayOrder: 3,
    },
  ];

  for (const rule of rules) {
    await prisma.rule.upsert({
      where: { slug: rule.slug },
      update: { title: rule.title, bodyMarkdown: rule.bodyMarkdown, displayOrder: rule.displayOrder },
      create: { ...rule, isPublished: true },
    });
  }

  const faqCount = await prisma.faq.count();
  if (faqCount === 0) {
    await prisma.faq.createMany({
      data: [
        {
          question: "When are the NavaSrushti'27 events?",
          answer:
            "Podcast & Launch is on 29 Jan 2027, Ideathon is on 19 Feb 2027, and the 36-Hour National Hackathon is on 27-28 Feb 2027 at SNIST Hyderabad.",
          displayOrder: 1,
        },
        {
          question: "Can I join both Ideathon and Hackathon?",
          answer:
            "Yes. Register separately for each event. Your email can belong to one team in Ideathon and one team in Hackathon.",
          displayOrder: 2,
        },
        {
          question: "When do I get the WhatsApp community link?",
          answer:
            "The WhatsApp community link is unlocked on your dashboard only after your payment is verified on the server.",
          displayOrder: 3,
        },
        {
          question: "How do I reach the organising team?",
          answer: "Call 9441714975 or email navasrushti@sreenidhi.edu.in.",
          displayOrder: 4,
        },
      ],
    });
  }

  const templates = [
    {
      name: "payment_reminder_email",
      channel: NotificationChannel.EMAIL,
      subject: "Complete your NavaSrushti'27 registration — Team {{teamCode}}",
      bodyTemplate:
        "Hello {{leadName}},\n\nYour team {{teamName}} ({{teamCode}}) for {{eventName}} is saved but payment is still incomplete.\n\nComplete your registration here: {{paymentUrl}}\n\nHelp: 9441714975 | navasrushti@sreenidhi.edu.in",
      variablesJson: ["leadName", "teamName", "teamCode", "eventName", "paymentUrl"],
      approvalStatus: TemplateApprovalStatus.APPROVED,
    },
    {
      name: "payment_reminder_whatsapp",
      channel: NotificationChannel.WHATSAPP,
      providerTemplateName: "ns27_payment_reminder_v1",
      providerTemplateLang: "en",
      subject: null,
      bodyTemplate:
        "Hi {{leadName}}, team {{teamName}} ({{teamCode}}) for {{eventName}} is awaiting payment. Complete it before the deadline: {{paymentUrl}}",
      variablesJson: ["leadName", "teamName", "teamCode", "eventName", "paymentUrl"],
      approvalStatus: TemplateApprovalStatus.DRAFT,
    },
  ];

  for (const tpl of templates) {
    await prisma.messageTemplate.upsert({
      where: { name: tpl.name },
      update: {},
      create: tpl,
    });
  }
}

async function seedAccounts() {
  const isProd = process.env.NODE_ENV === "production";

  const envAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const envAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
  const envDeskEmail = process.env.SEED_VOLUNTEER_EMAIL?.trim().toLowerCase();
  const envDeskPassword = process.env.SEED_VOLUNTEER_PASSWORD;

  if (isProd) {
    if (envAdminEmail && envAdminPassword && envAdminPassword !== "ChangeMe-DevOnly-2027!") {
      const adminHash = await hash(envAdminPassword, ARGON2_OPTIONS);
      await prisma.user.upsert({
        where: { email: envAdminEmail },
        update: { passwordHash: adminHash, role: UserRole.SUPER_ADMIN, isActive: true, emailVerifiedAt: new Date() },
        create: {
          email: envAdminEmail,
          passwordHash: adminHash,
          role: UserRole.SUPER_ADMIN,
          isActive: true,
          emailVerifiedAt: new Date(),
        },
      });
    } else {
      console.warn("Skipping default SUPER_ADMIN in production (set SEED_SUPER_ADMIN_EMAIL & SEED_SUPER_ADMIN_PASSWORD to seed one).");
    }

    if (envDeskEmail && envDeskPassword && envDeskPassword !== "ChangeMe-DeskDev-2027!") {
      const deskHash = await hash(envDeskPassword, ARGON2_OPTIONS);
      await prisma.user.upsert({
        where: { email: envDeskEmail },
        update: { passwordHash: deskHash, role: UserRole.VOLUNTEER, isActive: true, emailVerifiedAt: new Date() },
        create: {
          email: envDeskEmail,
          passwordHash: deskHash,
          role: UserRole.VOLUNTEER,
          isActive: true,
          emailVerifiedAt: new Date(),
        },
      });
    }
    return;
  }

  const adminEmail = envAdminEmail || "admin@navasrushti.local";
  const adminPassword = envAdminPassword || "ChangeMe-DevOnly-2027!";
  const adminHash = await hash(adminPassword, ARGON2_OPTIONS);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: adminHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      emailVerifiedAt: new Date(),
    },
  });

  const deskEmail = envDeskEmail || "desk@navasrushti.local";
  const deskPassword = envDeskPassword || "ChangeMe-DeskDev-2027!";
  const deskHash = await hash(deskPassword, ARGON2_OPTIONS);

  await prisma.user.upsert({
    where: { email: deskEmail },
    update: {},
    create: {
      email: deskEmail,
      passwordHash: deskHash,
      role: UserRole.VOLUNTEER,
      isActive: true,
      emailVerifiedAt: new Date(),
    },
  });
}

async function main() {
  const events = await seedEvents();
  await seedProblemStatements(events[EventType.HACKATHON].id, events[EventType.IDEATHON].id);
  await seedScheduleAndFlags(events);
  await seedSettingsRulesFaqsTemplates();
  await seedAccounts();
  console.warn("Seed complete for NavaSrushti'27.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
