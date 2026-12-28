import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventType, OrderStatus, PaymentStatus, PrismaClient, TeamStatus, UserRole } from "@prisma/client";
import crypto from "node:crypto";
import { MockRazorpayProvider } from "@/providers/razorpay/mock.provider";
import { setRazorpayProviderForTest } from "@/providers/razorpay";
import { createOrReuseOrder, handlePaymentVerifyHint } from "@/modules/payments/service";
import { processRazorpayWebhook } from "@/modules/payments/webhook";
import { reconcilePendingOrders } from "@/modules/payments/reconcile";
import type { AuthSession } from "@/modules/auth/session";

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const hasDb = Boolean(dbUrl);

describe.skipIf(!hasDb)("Payments, forged/replayed/out-of-order webhooks & reconciliation (PostgreSQL)", () => {
  const prisma = new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
  });
  const mockRzp = new MockRazorpayProvider("test_wh_secret_2027");
  const suffix = crypto.randomBytes(4).toString("hex");
  let userId = "";
  let teamId = "";
  let team2Id = "";
  let eventFee = 100000;
  let session: AuthSession;

  const ctx = { ip: "127.0.0.1", ipHash: `ip-${suffix}` };

  beforeAll(async () => {
    setRazorpayProviderForTest(mockRzp);
    const event = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    eventFee = event.feePaise > 0 ? event.feePaise : 100000;

    const user = await prisma.user.create({
      data: { email: `pay-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    userId = user.id;
    session = {
      sessionId: crypto.randomUUID(),
      userId,
      email: user.email,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };

    const t1 = await prisma.team.create({
      data: {
        eventId: event.id,
        leaderUserId: userId,
        code: `NS27-HK-P${suffix}`,
        name: `PayTeam-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    teamId = t1.id;

    const idEvent = await prisma.event.findUniqueOrThrow({ where: { type: EventType.IDEATHON } });
    const t2 = await prisma.team.create({
      data: {
        eventId: idEvent.id,
        leaderUserId: userId,
        code: `NS27-ID-P${suffix}`,
        name: `PayIdea-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    team2Id = t2.id;
  });

  afterAll(async () => {
    setRazorpayProviderForTest(null);
    await prisma.payment.deleteMany({ where: { teamId: { in: [teamId, team2Id] } } });
    await prisma.order.deleteMany({ where: { teamId: { in: [teamId, team2Id] } } });
    await prisma.qrToken.deleteMany({ where: { teamId: { in: [teamId, team2Id] } } });
    await prisma.team.deleteMany({ where: { id: { in: [teamId, team2Id] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("reuses active order (no double charge), rejects forged webhook, blocks mismatch, handles replay & out-of-order", async () => {
    const o1 = await createOrReuseOrder(teamId, session, ctx);
    const o2 = await createOrReuseOrder(teamId, session, ctx);
    expect(o2.razorpayOrderId).toBe(o1.razorpayOrderId);
    expect(o2.reused).toBe(true);
    expect(o1.amountPaise).toBe(eventFee);

    // Browser hint while unpaid does NOT mark PAID or expose WhatsApp link
    const hintBefore = await handlePaymentVerifyHint(teamId, session);
    expect(hintBefore.paid).toBe(false);
    expect(hintBefore.whatsappCommunityUrl).toBeNull();

    // 1. Forged signature -> 401
    const mismatchBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_bad_${suffix}`,
            order_id: o1.razorpayOrderId,
            amount: 100, // Wrong amount!
            currency: "INR",
            status: "captured",
          },
        },
      },
    });

    await expect(
      processRazorpayWebhook({
        rawBody: mismatchBody,
        signature: "forged_sig",
        eventIdHeader: `evt_forged_${suffix}`,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    // 2. Valid signature but amount mismatch -> flagged MISMATCH, NOT PAID
    await processRazorpayWebhook({
      rawBody: mismatchBody,
      signature: mockRzp.signWebhookBody(mismatchBody),
      eventIdHeader: `evt_mismatch_${suffix}`,
    });
    const afterMismatch = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    expect(afterMismatch.status).not.toBe(TeamStatus.PAID);
    const mismatchRow = await prisma.payment.findUniqueOrThrow({
      where: { razorpayPaymentId: `pay_bad_${suffix}` },
    });
    expect(mismatchRow.status).toBe(PaymentStatus.MISMATCH);

    // 3. Valid capture webhook -> PAID + WhatsApp unlocked
    const goodBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_good_${suffix}`,
            order_id: o1.razorpayOrderId,
            amount: o1.amountPaise,
            currency: o1.currency,
            status: "captured",
            method: "upi",
          },
        },
      },
    });
    const goodSig = mockRzp.signWebhookBody(goodBody);
    const first = await processRazorpayWebhook({
      rawBody: goodBody,
      signature: goodSig,
      eventIdHeader: `evt_good_${suffix}`,
    });
    expect(first.duplicate).toBe(false);

    // 4. Replay same event ID -> duplicate=true, no error
    const replay = await processRazorpayWebhook({
      rawBody: goodBody,
      signature: goodSig,
      eventIdHeader: `evt_good_${suffix}`,
    });
    expect(replay.duplicate).toBe(true);

    // 5. Out-of-order payment.failed after PAID -> team remains PAID
    const lateFailBody = JSON.stringify({
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: `pay_latefail_${suffix}`,
            order_id: o1.razorpayOrderId,
            amount: o1.amountPaise,
            currency: o1.currency,
            status: "failed",
          },
        },
      },
    });
    await processRazorpayWebhook({
      rawBody: lateFailBody,
      signature: mockRzp.signWebhookBody(lateFailBody),
      eventIdHeader: `evt_latefail_${suffix}`,
    });

    const finalTeam = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    expect(finalTeam.status).toBe(TeamStatus.PAID);

    // 6. Second order refused once PAID
    await expect(createOrReuseOrder(teamId, session, ctx)).rejects.toMatchObject({
      code: "ALREADY_PAID",
    });

    // 7. Browser hint now returns paid=true and WhatsApp URL
    const hintAfter = await handlePaymentVerifyHint(teamId, session);
    expect(hintAfter.paid).toBe(true);
    expect(hintAfter.whatsappCommunityUrl).toBeTruthy();

    // 8. Reconciliation catches missed webhook on team2
    const t2Order = await createOrReuseOrder(team2Id, session, ctx);
    mockRzp.seedMockPayment({
      id: `pay_recon_${suffix}`,
      orderId: t2Order.razorpayOrderId,
      amountPaise: t2Order.amountPaise,
      currency: t2Order.currency,
      status: "captured",
      method: "card",
    });
    await reconcilePendingOrders(50);
    const t2After = await prisma.team.findUniqueOrThrow({ where: { id: team2Id } });
    const t2OrderAfter = await prisma.order.findUniqueOrThrow({ where: { id: t2Order.orderId } });
    expect(t2After.status).toBe(TeamStatus.PAID);
    expect(t2OrderAfter.status).toBe(OrderStatus.PAID);
  });
});
