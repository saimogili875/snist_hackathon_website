import { describe, expect, it, vi, beforeEach } from "vitest";
import { UserRole } from "@prisma/client";
import {
  adminLiveRecordsQuerySchema,
  adminPaymentsQuerySchema,
  adminTeamsQuerySchema,
} from "@/modules/admin/schemas";

const mockRequireAuth = vi.fn();

vi.mock("@/modules/auth/guards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/auth/guards")>();
  return {
    ...actual,
    requireRole: async (request: Request, allowed: readonly UserRole[]) => {
      const session = await mockRequireAuth(request);
      if (!allowed.includes(session.role)) {
        const { AppError } = await import("@/lib/errors");
        throw new AppError(403, "FORBIDDEN", "You do not have permission to access this resource.");
      }
      return session;
    },
    requireCsrf: () => undefined,
  };
});

describe("Admin schemas for pagination, event filter, and live records", () => {
  it("parses adminTeamsQuerySchema with offset, limit, and eventSlug", () => {
    const ok = adminTeamsQuerySchema.parse({
      q: "lead@snist.edu.in",
      eventSlug: "hackathon",
      limit: "25",
      offset: "50",
    });
    expect(ok.eventSlug).toBe("hackathon");
    expect(ok.limit).toBe(25);
    expect(ok.offset).toBe(50);
    expect(ok.q).toBe("lead@snist.edu.in");

    expect(adminTeamsQuerySchema.safeParse({ eventSlug: "invalid" }).success).toBe(false);
    expect(adminTeamsQuerySchema.safeParse({ offset: "-1" }).success).toBe(false);
  });

  it("parses adminPaymentsQuerySchema with eventSlug and pagination", () => {
    const ok = adminPaymentsQuerySchema.parse({
      eventSlug: "ideathon",
      q: "NS27-ID",
      limit: "25",
      offset: "25",
    });
    expect(ok.eventSlug).toBe("ideathon");
    expect(ok.limit).toBe(25);
    expect(ok.offset).toBe(25);
  });

  it("parses adminLiveRecordsQuerySchema for submissions, checkins, and coupons", () => {
    expect(
      adminLiveRecordsQuerySchema.parse({ resource: "submissions", eventSlug: "hackathon" }).resource,
    ).toBe("submissions");
    expect(
      adminLiveRecordsQuerySchema.parse({ resource: "checkins", offset: "10" }).offset,
    ).toBe(10);
    expect(
      adminLiveRecordsQuerySchema.parse({ resource: "coupons" }).resource,
    ).toBe("coupons");
    expect(adminLiveRecordsQuerySchema.safeParse({ resource: "users" }).success).toBe(false);
  });
});

describe("Admin route role access (SUPER_ADMIN only)", () => {
  beforeEach(() => {
    mockRequireAuth.mockReset();
  });

  it("denies VOLUNTEER and ORGANISER on /api/admin/live, /api/admin/payments, and /api/admin/notifications/payment-link", async () => {
    const { GET: getLive } = await import("@/app/api/admin/live/route");
    const { GET: getPayments } = await import("@/app/api/admin/payments/route");
    const { POST: postPayLink } = await import("@/app/api/admin/notifications/payment-link/route");

    for (const role of [UserRole.VOLUNTEER, UserRole.ORGANISER, UserRole.STUDENT]) {
      mockRequireAuth.mockResolvedValue({
        sessionId: "s1",
        userId: "u1",
        email: "desk@snist.edu.in",
        role,
        csrfSecret: "c",
        expiresAt: new Date(Date.now() + 60_000),
      });

      const liveRes = await getLive(new Request("http://localhost:3000/api/admin/live?resource=checkins"));
      expect(liveRes.status).toBe(403);

      const payRes = await getPayments(new Request("http://localhost:3000/api/admin/payments"));
      expect(payRes.status).toBe(403);

      const linkRes = await postPayLink(
        new Request("http://localhost:3000/api/admin/notifications/payment-link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allPending: true, channel: "EMAIL" }),
        }),
      );
      expect(linkRes.status).toBe(403);
    }
  });
});
