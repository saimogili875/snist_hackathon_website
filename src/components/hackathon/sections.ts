export type HackathonTabId =
  | "overview"
  | "problems-schedule"
  | "submissions-venue"
  | "updates-doubt"
  | "rules-wrapup";

export interface HackathonSectionDef {
  id: string;
  order: number;
  label: string;
  tab: HackathonTabId;
}

export interface HackathonTabDef {
  id: HackathonTabId;
  label: string;
  rangeLabel: string;
  sections: readonly HackathonSectionDef[];
}

// EXACT 15-section order mandated by docs/SPEC.md
export const HACKATHON_TABS: readonly HackathonTabDef[] = [
  {
    id: "overview",
    label: "Overview",
    rangeLabel: "1–3",
    sections: [
      { id: "sec-1-team", order: 1, label: "1. Team Details", tab: "overview" },
      { id: "sec-2-status", order: 2, label: "2. Registration Status", tab: "overview" },
      { id: "sec-3-desk-qr", order: 3, label: "3. Registration Desk Team QR", tab: "overview" },
    ],
  },
  {
    id: "problems-schedule",
    label: "Problems & Schedule",
    rangeLabel: "4–6",
    sections: [
      { id: "sec-4-problems", order: 4, label: "4. Problem Statements & Themes", tab: "problems-schedule" },
      { id: "sec-5-schedule", order: 5, label: "5. Event Schedule", tab: "problems-schedule" },
      { id: "sec-6-countdown", order: 6, label: "6. Countdown Checkpoints", tab: "problems-schedule" },
    ],
  },
  {
    id: "submissions-venue",
    label: "Submissions & Venue",
    rangeLabel: "7–10",
    sections: [
      { id: "sec-7-submissions", order: 7, label: "7. Submissions", tab: "submissions-venue" },
      { id: "sec-8-mentor", order: 8, label: "8. Mentor Allotted", tab: "submissions-venue" },
      { id: "sec-9-food-qr", order: 9, label: "9. Food Coupons QR", tab: "submissions-venue" },
      { id: "sec-10-venue", order: 10, label: "10. Venue & Hall Allotment", tab: "submissions-venue" },
    ],
  },
  {
    id: "updates-doubt",
    label: "Updates & Doubt",
    rangeLabel: "11–12",
    sections: [
      { id: "sec-11-announcements", order: 11, label: "11. Live Announcements", tab: "updates-doubt" },
      { id: "sec-12-doubt", order: 12, label: "12. Ask a Doubt", tab: "updates-doubt" },
    ],
  },
  {
    id: "rules-wrapup",
    label: "Rules & Wrap-Up",
    rangeLabel: "13–15",
    sections: [
      { id: "sec-13-rules", order: 13, label: "13. Rules & Code of Conduct", tab: "rules-wrapup" },
      { id: "sec-14-certificate", order: 14, label: "14. Certificate", tab: "rules-wrapup" },
      { id: "sec-15-feedback", order: 15, label: "15. Feedback", tab: "rules-wrapup" },
    ],
  },
] as const;

export const HACKATHON_SECTIONS: readonly HackathonSectionDef[] = HACKATHON_TABS.flatMap(
  (tab) => tab.sections,
);
