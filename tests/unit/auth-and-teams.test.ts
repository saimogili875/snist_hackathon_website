import { describe, expect, it } from "vitest";
import { OtpPurpose } from "@prisma/client";
import { signVerificationGrant, verifyVerificationGrant } from "@/modules/auth/otp";
import { normalizePhoneToE164, registerTeamSchema } from "@/modules/teams/schemas";
import { loginSchema, passwordSchema } from "@/modules/auth/schemas";
import { issueOpaqueQrToken } from "@/modules/checkin/qr-token";
import { renderOtpEmail } from "@/providers/email/templates/branded";
import {
  MockEmailProvider,
  clearMockEmailOutbox,
  getMockEmailOutbox,
} from "@/providers/email/mock.provider";

describe("registration schemas & phone normalization", () => {
  it("normalizes Indian 10-digit numbers to E.164", () => {
    expect(normalizePhoneToE164("9441714975")).toBe("+919441714975");
    expect(normalizePhoneToE164("+91 94417-14975")).toBe("+919441714975");
    expect(normalizePhoneToE164("919441714975")).toBe("+919441714975");
  });

  it("rejects client-supplied status, role, feePaise, or leaderUserId via .strict()", () => {
    const base = {
      eventSlug: "hackathon",
      teamName: "Root Builders",
      password: "Team@2027!",
      verificationToken: "v".repeat(40),
      privacyConsent: true,
      members: [
        {
          name: "Lead One",
          email: "lead@snist.edu.in",
          phone: "9441714975",
          college: "SNIST",
          academicYear: "3",
          rollNumber: "24311A0501",
          isLead: true,
        },
        {
          name: "Member Two",
          email: "m2@snist.edu.in",
          phone: "9876543210",
          college: "SNIST",
          academicYear: "3",
          rollNumber: "24311A0502",
          isLead: false,
        },
      ],
    };

    expect(registerTeamSchema.safeParse(base).success).toBe(true);
    expect(registerTeamSchema.safeParse({ ...base, status: "PAID" }).success).toBe(false);
    expect(registerTeamSchema.safeParse({ ...base, role: "SUPER_ADMIN" }).success).toBe(false);
    expect(registerTeamSchema.safeParse({ ...base, feePaise: 0 }).success).toBe(false);
    expect(registerTeamSchema.safeParse({ ...base, leaderUserId: "evil" }).success).toBe(false);
    expect(registerTeamSchema.safeParse({ ...base, privacyConsent: false }).success).toBe(false);
  });

  it("rejects Podcast as a registration eventSlug", () => {
    const res = registerTeamSchema.safeParse({ eventSlug: "podcast" });
    expect(res.success).toBe(false);
  });
});

describe("OTP verification grants", () => {
  const pepper = "p".repeat(64);
  const now = Date.now();

  it("accepts a valid grant matching purpose and normalized email", () => {
    const token = signVerificationGrant(
      {
        otpId: "11111111-1111-4111-8111-111111111111",
        email: "lead@snist.edu.in",
        purpose: OtpPurpose.LEAD_EMAIL_VERIFY,
        exp: now + 60_000,
      },
      pepper,
    );
    const verified = verifyVerificationGrant(
      token,
      OtpPurpose.LEAD_EMAIL_VERIFY,
      "LEAD@snist.edu.in",
      pepper,
      now,
    );
    expect(verified.otpId).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("rejects expired, tampered, cross-purpose, and cross-email grants", () => {
    const token = signVerificationGrant(
      {
        otpId: "11111111-1111-4111-8111-111111111111",
        email: "lead@snist.edu.in",
        purpose: OtpPurpose.LEAD_EMAIL_VERIFY,
        exp: now + 60_000,
      },
      pepper,
    );

    expect(() =>
      verifyVerificationGrant(token, OtpPurpose.PASSWORD_RESET, "lead@snist.edu.in", pepper, now),
    ).toThrow();
    expect(() =>
      verifyVerificationGrant(token, OtpPurpose.LEAD_EMAIL_VERIFY, "other@snist.edu.in", pepper, now),
    ).toThrow();
    expect(() =>
      verifyVerificationGrant(token, OtpPurpose.LEAD_EMAIL_VERIFY, "lead@snist.edu.in", pepper, now + 61_000),
    ).toThrow();
    expect(() =>
      verifyVerificationGrant(`${token}tampered`, OtpPurpose.LEAD_EMAIL_VERIFY, "lead@snist.edu.in", pepper, now),
    ).toThrow();
  });
});

describe("opaque QR tokens & branded email templates", () => {
  it("generates opaque signed QR tokens containing no PII", () => {
    process.env.DATABASE_URL ??= "postgresql://u:p@localhost:5432/db";
    process.env.SESSION_SECRET ??= "s".repeat(64);
    process.env.OTP_PEPPER ??= "o".repeat(64);
    process.env.CSRF_SECRET ??= "c".repeat(64);
    process.env.QR_SIGNING_SECRET ??= "q".repeat(64);
    process.env.FILE_SIGNING_SECRET ??= "f".repeat(64);
    process.env.PII_HASH_PEPPER ??= "h".repeat(64);

    const a = issueOpaqueQrToken();
    const b = issueOpaqueQrToken();
    expect(a.rawToken).toMatch(/^ns27\.[A-Za-z0-9_-]+\.[a-f0-9]{32}$/);
    expect(a.rawToken).not.toBe(b.rawToken);
    expect(a.tokenHash).not.toBe(a.rawToken);
    expect(a.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("escapes HTML in branded OTP emails and delivers via MockEmailProvider", async () => {
    clearMockEmailOutbox();
    const rendered = renderOtpEmail({
      purposeLabel: "Verify <script>alert(1)</script>",
      code: "654321",
      expiresMinutes: 10,
    });
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).toContain("&lt;script&gt;");
    expect(rendered.html).toContain("NavaSrushti'27");
    expect(rendered.html).toContain("#000000");

    const provider = new MockEmailProvider();
    const res = await provider.send({
      to: "lead@snist.edu.in",
      subject: "OTP",
      html: rendered.html,
      text: rendered.text,
    });
    expect(res.accepted).toBe(true);
    expect(getMockEmailOutbox()).toHaveLength(1);
    clearMockEmailOutbox();
  });
});

describe("passwordSchema validation", () => {
  it("accepts 10–128 char passwords with uppercase, lowercase, number, and special char", () => {
    expect(passwordSchema.safeParse("Abcd1234!@").success).toBe(true); // 10 chars
    expect(passwordSchema.safeParse(`Ab1!${"x".repeat(124)}`).success).toBe(true); // 128 chars
  });

  it("rejects passwords outside 10–128 chars or missing any character class", () => {
    expect(passwordSchema.safeParse("Sai@1234").success).toBe(false); // legacy 8-char rejected on signup/reset
    expect(passwordSchema.safeParse("Abcd1234!").success).toBe(false); // 9 chars (too short)
    expect(passwordSchema.safeParse(`Ab1!${"x".repeat(125)}`).success).toBe(false); // 129 chars (too long)
    expect(passwordSchema.safeParse("abcd1234!@").success).toBe(false); // missing uppercase
    expect(passwordSchema.safeParse("ABCD1234!@").success).toBe(false); // missing lowercase
    expect(passwordSchema.safeParse("Abcdefgh!@").success).toBe(false); // missing number
    expect(passwordSchema.safeParse("Abcd123456").success).toBe(false); // missing special char
  });

  it("still allows existing users with legacy 4–8 char passwords to log in", () => {
    expect(loginSchema.safeParse({ email: "lead@snist.edu.in", password: "Ab1!" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "lead@snist.edu.in", password: "Sai@1234" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "lead@snist.edu.in", password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "lead@snist.edu.in", password: "x".repeat(129) }).success).toBe(false);
  });
});
