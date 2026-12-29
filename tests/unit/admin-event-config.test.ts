import { describe, expect, it } from "vitest";
import { adminEventUpdateSchema } from "@/modules/admin/schemas";

const eventId = "11111111-1111-4111-8111-111111111111";

describe("adminEventUpdateSchema", () => {
  it("accepts valid integer paise fees (including 0) and https WhatsApp links", () => {
    expect(adminEventUpdateSchema.safeParse({ eventId, feePaise: 0 }).success).toBe(true);
    expect(
      adminEventUpdateSchema.safeParse({
        eventId,
        feePaise: 100000,
        whatsappCommunityUrl: "https://chat.whatsapp.com/RealInvite123",
      }).success,
    ).toBe(true);
    expect(
      adminEventUpdateSchema.safeParse({
        eventId,
        whatsappCommunityUrl: null,
      }).success,
    ).toBe(true);
    expect(
      adminEventUpdateSchema.safeParse({
        eventId,
        whatsappCommunityUrl: "",
      }).success,
    ).toBe(true);
  });

  it("rejects negative/fractional fees, non-https URLs, empty updates, and extra fields", () => {
    expect(adminEventUpdateSchema.safeParse({ eventId }).success).toBe(false);
    expect(adminEventUpdateSchema.safeParse({ eventId, feePaise: -1 }).success).toBe(false);
    expect(adminEventUpdateSchema.safeParse({ eventId, feePaise: 99.5 }).success).toBe(false);
    expect(
      adminEventUpdateSchema.safeParse({
        eventId,
        whatsappCommunityUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);
    expect(
      adminEventUpdateSchema.safeParse({
        eventId,
        whatsappCommunityUrl: "http://chat.whatsapp.com/Insecure",
      }).success,
    ).toBe(false);
    expect(
      adminEventUpdateSchema.safeParse({
        eventId,
        feePaise: 100,
        role: "SUPER_ADMIN",
      }).success,
    ).toBe(false);
  });
});
