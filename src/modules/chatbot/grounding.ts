import { db } from "@/lib/db";
import { formatIst } from "@/lib/time";

/**
 * Loads ONLY published public event data (events, schedule, rules, FAQs).
 * NEVER reads users, teams, team_members, orders, payments, sessions, or OTPs.
 */
export async function loadPublicGroundingContext(): Promise<string> {
  const [events, schedule, rules, faqs] = await Promise.all([
    db.event.findMany({
      orderBy: { displayOrder: "asc" },
      select: {
        name: true,
        startsAt: true,
        endsAt: true,
        registrationDeadline: true,
        minTeamSize: true,
        maxTeamSize: true,
        feePaise: true,
        currency: true,
      },
    }),
    db.scheduleItem.findMany({
      where: { isPublished: true },
      orderBy: [{ displayOrder: "asc" }, { startsAt: "asc" }],
      take: 30,
      select: { title: true, startsAt: true, endsAt: true, location: true, event: { select: { name: true } } },
    }),
    db.rule.findMany({
      where: { isPublished: true },
      orderBy: { displayOrder: "asc" },
      select: { title: true, bodyMarkdown: true },
    }),
    db.faq.findMany({
      where: { isPublished: true },
      orderBy: { displayOrder: "asc" },
      select: { question: true, answer: true },
    }),
  ]);

  const lines: string[] = [
    "Event: NavaSrushti'27, SNIST Hyderabad (CSE, Cyber Security & IT). Theme: Where Ideas Take Root.",
    "Help desk: 9441714975 | navasrushti@sreenidhi.edu.in",
    "",
    "EVENTS:",
    ...events.map(
      (e) =>
        `- ${e.name}: ${formatIst(e.startsAt)} to ${formatIst(e.endsAt)} IST | Team size ${e.minTeamSize}-${e.maxTeamSize} | Fee ${e.currency} ${(e.feePaise / 100).toFixed(0)} | Reg deadline ${formatIst(e.registrationDeadline)} IST`,
    ),
    "",
    "SCHEDULE:",
    ...schedule.map(
      (s) =>
        `- [${s.event.name}] ${s.title}: ${formatIst(s.startsAt)}–${formatIst(s.endsAt)} IST${s.location ? ` (${s.location})` : ""}`,
    ),
    "",
    "RULES:",
    ...rules.map((r) => `- ${r.title}: ${r.bodyMarkdown}`),
    "",
    "FAQS:",
    ...faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`),
  ];

  return lines.join("\n");
}
