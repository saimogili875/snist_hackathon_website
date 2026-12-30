import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventType, OrderStatus, PaymentStatus, PrismaClient, TeamStatus, UserRole } from "@prisma/client";
import crypto from "node:crypto";
import type { RazorpayProvider } from "@/providers/razorpay/interface";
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
  const realCommunityUrl = "https://chat.whatsapp.com/PayTestOfficialGroup27";
  let userId = "";
  let teamId = "";
  let team2Id = "";
  let team3Id = "";
  let hackEventId = "";
  let originalHackUrl: string | null = null;
  let eventFee = 100000;
  let session: AuthSession;

  const ctx = { ip: "127.0.0.1", ipHash: `ip-${suffix}` };

  beforeAll(async () => {
    setRazorpayProviderForTest(mockRzp);
    const event = await prisma.event.findUniqueOrThrow({ where: { type: EventType.HACKATHON } });
    hackEventId = event.id;
    originalHackUrl = event.whatsappCommunityUrl;
    eventFee = event.feePaise > 0 ? event.feePaise : 100000;
    await prisma.event.update({
      where: { id: event.id },
      data: { whatsappCommunityUrl: realCommunityUrl },
    });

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

    const u3 = await prisma.user.create({
      data: { email: `pay3-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    const t3 = await prisma.team.create({
      data: {
        eventId: event.id,
        leaderUserId: u3.id,
        code: `NS27-HK-R${suffix}`,
        name: `PayRetry-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    team3Id = t3.id;
  });

  afterAll(async () => {
    setRazorpayProviderForTest(null);
    await prisma.event.update({
      where: { id: hackEventId },
      data: { whatsappCommunityUrl: originalHackUrl },
    });
    await prisma.payment.deleteMany({ where: { teamId: { in: [teamId, team2Id, team3Id] } } });
    await prisma.order.deleteMany({ where: { teamId: { in: [teamId, team2Id, team3Id] } } });
    await prisma.qrToken.deleteMany({ where: { teamId: { in: [teamId, team2Id, team3Id] } } });
    await prisma.team.deleteMany({ where: { id: { in: [teamId, team2Id, team3Id] } } });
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

    // 4b. order.paid with a different event ID for the same payment ID settles only once
    const orderPaidBody = JSON.stringify({
      event: "order.paid",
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
    await processRazorpayWebhook({
      rawBody: orderPaidBody,
      signature: mockRzp.signWebhookBody(orderPaidBody),
      eventIdHeader: `evt_order_paid_${suffix}`,
    });
    const capturedRows = await prisma.payment.count({
      where: { teamId, status: PaymentStatus.CAPTURED },
    });
    expect(capturedRows).toBe(1);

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

    // 7. Browser hint now returns paid=true, paymentState=paid, and real WhatsApp URL
    const hintAfter = await handlePaymentVerifyHint(teamId, session);
    expect(hintAfter.paid).toBe(true);
    expect(hintAfter.paymentState).toBe("paid");
    expect(hintAfter.whatsappCommunityUrl).toBe(realCommunityUrl);

    // 7b. Authorized-but-uncaptured payment does NOT mark team PAID
    const t3Team = await prisma.team.findUniqueOrThrow({ where: { id: team3Id } });
    const t3Session: AuthSession = {
      sessionId: crypto.randomUUID(),
      userId: t3Team.leaderUserId,
      email: `pay3-${suffix}@test.local`,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
    const t3MockOrder = await createOrReuseOrder(team3Id, t3Session, ctx);
    expect(t3MockOrder.mockMode).toBe(true);
    mockRzp.seedMockPayment({
      id: `pay_auth_${suffix}`,
      orderId: t3MockOrder.razorpayOrderId,
      amountPaise: t3MockOrder.amountPaise,
      currency: t3MockOrder.currency,
      status: "authorized",
    });
    const hintAuth = await handlePaymentVerifyHint(team3Id, t3Session);
    expect(hintAuth.paid).toBe(false);
    expect(hintAuth.paymentState).toBe("authorized_pending_capture");
    expect(hintAuth.whatsappCommunityUrl).toBeNull();

    // 7c. Switching from mock to non-mock provider expires stale order_mock_* and creates fresh order
    const fakeTestProvider: RazorpayProvider = {
      isMock: false,
      mode: "test",
      async createOrder(input) {
        return {
          id: `order_real_${suffix}`,
          amountPaise: input.amountPaise,
          currency: input.currency,
          receipt: input.receipt,
          status: "created",
        };
      },
      async fetchOrderPayments() {
        return [];
      },
      verifyWebhookSignature(rawBody, signature) {
        return mockRzp.verifyWebhookSignature(rawBody, signature);
      },
    };
    setRazorpayProviderForTest(fakeTestProvider);
    const t3RealOrder = await createOrReuseOrder(team3Id, t3Session, ctx);
    expect(t3RealOrder.reused).toBe(false);
    expect(t3RealOrder.razorpayOrderId).toBe(`order_real_${suffix}`);
    expect(t3RealOrder.mockMode).toBe(false);
    const expiredMock = await prisma.order.findUniqueOrThrow({ where: { id: t3MockOrder.orderId } });
    expect(expiredMock.status).toBe(OrderStatus.EXPIRED);

    // 7d. payment.failed webhook moves PAYMENT_PENDING -> INCOMPLETE and allows retry
    const failBody = JSON.stringify({
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: `pay_fail3_${suffix}`,
            order_id: t3RealOrder.razorpayOrderId,
            amount: t3RealOrder.amountPaise,
            currency: t3RealOrder.currency,
            status: "failed",
          },
        },
      },
    });
    await processRazorpayWebhook({
      rawBody: failBody,
      signature: mockRzp.signWebhookBody(failBody),
      eventIdHeader: `evt_fail3_${suffix}`,
    });
    const t3AfterFail = await prisma.team.findUniqueOrThrow({ where: { id: team3Id } });
    const t3OrderAfterFail = await prisma.order.findUniqueOrThrow({ where: { id: t3RealOrder.orderId } });
    expect(t3AfterFail.status).toBe(TeamStatus.INCOMPLETE);
    expect(t3OrderAfterFail.status).toBe(OrderStatus.FAILED);
    setRazorpayProviderForTest(mockRzp);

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

  it("reprocesses FAILED and stale RECEIVED webhooks safely across concurrent retries, while skipping PROCESSED", async () => {
    const u4 = await prisma.user.create({
      data: { email: `pay4-${suffix}@test.local`, role: UserRole.STUDENT },
    });
    const t4 = await prisma.team.create({
      data: {
        eventId: hackEventId,
        leaderUserId: u4.id,
        code: `NS27-HK-W${suffix}`,
        name: `PayWhRetry-${suffix}`,
        status: TeamStatus.INCOMPLETE,
      },
    });
    const s4: AuthSession = {
      sessionId: crypto.randomUUID(),
      userId: u4.id,
      email: u4.email,
      role: UserRole.STUDENT,
      csrfSecret: "csrf",
      expiresAt: new Date(Date.now() + 3600_000),
    };
    const order4 = await createOrReuseOrder(t4.id, s4, ctx);

    const retryEventId = `evt_retry_failed_${suffix}`;
    const capturedBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: `pay_wh_retry_${suffix}`,
            order_id: order4.razorpayOrderId,
            amount: order4.amountPaise,
            currency: order4.currency,
            status: "captured",
            method: "upi",
          },
        },
      },
    });
    const sig = mockRzp.signWebhookBody(capturedBody);

    try {
      // 1. Seed a prior FAILED webhook delivery for the same providerEventId
      await prisma.webhookEvent.create({
        data: {
          provider: "RAZORPAY",
          providerEventId: retryEventId,
          eventType: "payment.captured",
          signatureValid: true,
          rawBody: capturedBody,
          processingStatus: "FAILED",
          errorMessage: "Simulated transient DB timeout",
        },
      });

      // 2. Concurrent retries against FAILED: exactly one processes, the other sees duplicate: true
      const [r1, r2] = await Promise.all([
        processRazorpayWebhook({ rawBody: capturedBody, signature: sig, eventIdHeader: retryEventId }),
        processRazorpayWebhook({ rawBody: capturedBody, signature: sig, eventIdHeader: retryEventId }),
      ]);
      expect([r1.duplicate, r2.duplicate].sort()).toEqual([false, true]);

      const t4After = await prisma.team.findUniqueOrThrow({ where: { id: t4.id } });
      expect(t4After.status).toBe(TeamStatus.PAID);

      const whAfter = await prisma.webhookEvent.findUniqueOrThrow({
        where: { provider_providerEventId: { provider: "RAZORPAY", providerEventId: retryEventId } },
      });
      expect(whAfter.processingStatus).toBe("PROCESSED");
      expect(whAfter.errorMessage).toBeNull();

      // 3. Subsequent retry of PROCESSED is skipped
      const r3 = await processRazorpayWebhook({
        rawBody: capturedBody,
        signature: sig,
        eventIdHeader: retryEventId,
      });
      expect(r3.duplicate).toBe(true);

      // 4. Fresh RECEIVED (<60s) is skipped, stale RECEIVED (>60s) is reclaimed
      const staleEventId = `evt_retry_stale_${suffix}`;
      await prisma.webhookEvent.create({
        data: {
          provider: "RAZORPAY",
          providerEventId: staleEventId,
          eventType: "payment.captured",
          signatureValid: true,
          rawBody: capturedBody,
          processingStatus: "RECEIVED",
          receivedAt: new Date(), // fresh
        },
      });
      const freshRes = await processRazorpayWebhook({
        rawBody: capturedBody,
        signature: sig,
        eventIdHeader: staleEventId,
      });
      expect(freshRes.duplicate).toBe(true);

      await prisma.webhookEvent.update({
        where: { provider_providerEventId: { provider: "RAZORPAY", providerEventId: staleEventId } },
        data: { receivedAt: new Date(Date.now() - 120_000) },
      });
      const staleRes = await processRazorpayWebhook({
        rawBody: capturedBody,
        signature: sig,
        eventIdHeader: staleEventId,
      });
      expect(staleRes.duplicate).toBe(false);
    } finally {
      await prisma.webhookEvent.deleteMany({
        where: { providerEventId: { in: [retryEventId, `evt_retry_stale_${suffix}`] } },
      });
      await prisma.payment.deleteMany({ where: { teamId: t4.id } });
      await prisma.order.deleteMany({ where: { teamId: t4.id } });
      await prisma.qrToken.deleteMany({ where: { teamId: t4.id } });
      await prisma.team.deleteMany({ where: { id: t4.id } });
      await prisma.user.deleteMany({ where: { id: u4.id } });
    }
  });
});
