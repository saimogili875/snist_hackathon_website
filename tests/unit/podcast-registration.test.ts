import { describe, expect, it } from "vitest";
import { registerTeamSchema } from "@/modules/teams/schemas";

const validMember = {
  name: "Aarav Sharma",
  phone: "9876543210",
  college: "SNIST",
  academicYear: "3rd Year",
  rollNumber: "23311A0501",
  email: "aarav@snist.edu.in",
  isLead: true,
};

describe("Podcast & Launch individual registration schema", () => {
  it("allows podcast registration without teamName and with 1 member", () => {
    const parsed = registerTeamSchema.safeParse({
      eventSlug: "podcast",
      password: "Password@2027",
      verificationToken: "v".repeat(32),
      members: [validMember],
      privacyConsent: true,
      whatsappOptIn: false,
    });
    expect(parsed.success).toBe(true);
  });

  it("still requires teamName (>= 3 chars) for hackathon and ideathon", () => {
    const hackNoName = registerTeamSchema.safeParse({
      eventSlug: "hackathon",
      password: "Password@2027",
      verificationToken: "v".repeat(32),
      members: [validMember],
      privacyConsent: true,
    });
    expect(hackNoName.success).toBe(false);

    const ideaShortName = registerTeamSchema.safeParse({
      eventSlug: "ideathon",
      teamName: "AB",
      password: "Password@2027",
      verificationToken: "v".repeat(32),
      members: [validMember],
      privacyConsent: true,
    });
    expect(ideaShortName.success).toBe(false);
  });
});
