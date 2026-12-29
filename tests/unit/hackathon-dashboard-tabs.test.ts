import { describe, expect, it } from "vitest";
import { HACKATHON_SECTIONS, HACKATHON_TABS } from "@/components/hackathon/sections";

describe("HackathonDashboard tabs preserve exact SPEC.md 1–15 section order", () => {
  it("contains all 15 sections in strict ascending order with no duplicates", () => {
    const orders = HACKATHON_SECTIONS.map((s) => s.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

    const ids = HACKATHON_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(15);

    expect(HACKATHON_SECTIONS.map((s) => s.label)).toEqual([
      "1. Team Details",
      "2. Registration Status",
      "3. Registration Desk Team QR",
      "4. Problem Statements & Themes",
      "5. Event Schedule",
      "6. Countdown Checkpoints",
      "7. Submissions",
      "8. Mentor Allotted",
      "9. Food Coupons QR",
      "10. Venue & Hall Allotment",
      "11. Live Announcements",
      "12. Ask a Doubt",
      "13. Rules & Code of Conduct",
      "14. Certificate",
      "15. Feedback",
    ]);
  });

  it("maps every section cleanly back to its owning tab", () => {
    for (const tab of HACKATHON_TABS) {
      expect(tab.sections.length).toBeGreaterThan(0);
      for (const sec of tab.sections) {
        expect(sec.tab).toBe(tab.id);
      }
    }
  });
});
