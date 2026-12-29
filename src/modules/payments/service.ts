import {
  OrderStatus,
  PaymentStatus,
  PaymentVerifiedVia,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import { normalizeEmail } from "@/lib/crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getEnv } from "@/lib/env";
import { getRazorpayProvider } from "@/providers/razorpay";
import type { AuthSession } from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";
import { sanitizeCommunityUrl, settleCapturedPayment } from "@/modules/payments/settlement";

const ORDER_TTL_MS = 30 * 60 * 1000; // 30 minutes before an unpaid order can be refreshed

export interface PaymentOrderSummary {
  orderId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  receipt: string;
  keyId: string | null;
  mockMode: boolean;
  reused: boolean;
  teamStatus: TeamStatus;
}

/**
 * Creates a server-controlled Razorpay order strictly from events.feePaise in the DB.
 * Prevents double charging by returning any valid existing active order or refusing if PAID.
 */
export async function createOrReuseOrder(
  teamId: string,
  session: AuthSession,
  ctx: RequestContext,
): Promise<PaymentOrderSummary> {
  await enforceRateLimit({
    scope: "payment_order_user",
    key: session.userId,
    maxRequests: 10,
    windowSeconds: 300,
  });

  const team = await db.team.findUnique({
    where: { id: teamId },
    include: { event: true },
  });

  if (!team || team.leaderUserId !== session.userId) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }

  if (team.status === TeamStatus.PAID) {
    throw new AppError(409, "ALREADY_PAID", "This team is already paid and confirmed.");
  }
  if (team.status === TeamStatus.ON_HOLD || team.status === TeamStatus.REJECTED) {
    throw new AppError(409, "PAYMENT_BLOCKED", "Payment is currently blocked for this team. Please contact support.");
  }
  if (team.event.feePaise <= 0) {
    throw new AppError(400, "ZERO_FEE_EVENT", "This event does not require payment.");
  }

  const now = new Date();
  const env = getEnv();
  const provider = getRazorpayProvider();
  const mockMode = provider.isMock;
  const keyId = mockMode ? null : (env.RAZORPAY_KEY_ID || null);

  // Reuse any active unexpired order so a team can never be double-charged.
  // If we switched from mock mode to a real Razorpay provider, expire stale mock orders first.
  const activeOrder = await db.order.findFirst({
    where: {
      teamId: team.id,
      status: { in: [OrderStatus.CREATED, OrderStatus.ATTEMPTED] },
    },
    orderBy: { createdAt: "desc" },
  });

  if (activeOrder) {
    const isStaleMockOrder = !mockMode && activeOrder.razorpayOrderId.startsWith("order_mock_");
    const isUnexpired = !activeOrder.expiresAt || activeOrder.expiresAt.getTime() > now.getTime();
    if (!isStaleMockOrder && isUnexpired) {
      return {
        orderId: activeOrder.id,
        razorpayOrderId: activeOrder.razorpayOrderId,
        amountPaise: activeOrder.amountPaise,
        currency: activeOrder.currency,
        receipt: activeOrder.receipt,
        keyId,
        mockMode,
        reused: true,
        teamStatus: team.status,
      };
    }

    // Active order expired or came from mock mode -> mark EXPIRED before creating a fresh one.
    await db.order.update({
      where: { id: activeOrder.id },
      data: { status: OrderStatus.EXPIRED },
    });
  }

  const receipt = `${team.code}-${Date.now().toString(36).toUpperCase()}`.slice(0, 40);
  const providerOrder = await provider.createOrder({
    amountPaise: team.event.feePaise, // Strictly from DB
    currency: team.event.currency,
    receipt,
    notes: {
      teamId: team.id,
      teamCode: team.code,
      eventSlug: team.event.slug,
    },
  });

  const expiresAt = new Date(now.getTime() + ORDER_TTL_MS);

  const created = await db.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        teamId: team.id,
        eventId: team.eventId,
        razorpayOrderId: providerOrder.id,
        receipt: providerOrder.receipt,
        amountPaise: team.event.feePaise,
        currency: team.event.currency,
        status: OrderStatus.CREATED,
        createdByUserId: session.userId,
        expiresAt,
      },
    });

    if (team.status === TeamStatus.INCOMPLETE) {
      await tx.team.update({
        where: { id: team.id },
        data: { status: TeamStatus.PAYMENT_PENDING },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: session.userId,
        actorRole: session.role,
        action: "PAYMENT_ORDER_CREATED",
        targetType: "Order",
        targetId: order.id,
        afterJson: {
          teamId: team.id,
          teamCode: team.code,
          amountPaise: order.amountPaise,
          currency: order.currency,
          razorpayOrderId: order.razorpayOrderId,
        },
        ip: ctx.ip,
        requestId: ctx.requestId,
      },
    });

    return order;
  });

  return {
    orderId: created.id,
    razorpayOrderId: created.razorpayOrderId,
    amountPaise: created.amountPaise,
    currency: created.currency,
    receipt: created.receipt,
    keyId,
    mockMode,
    reused: false,
    teamStatus: TeamStatus.PAYMENT_PENDING,
  };
}

/**
 * Browser checkout callback hint: NEVER trusts the client or marks PAID directly.
 * Instead checks the Razorpay API server-side for captured payments on the team's order
 * and returns the authoritative DB status (including whatsappCommunityUrl ONLY when PAID).
 */
export type PaymentHintState = "paid" | "authorized_pending_capture" | "pending";

export async function handlePaymentVerifyHint(
  teamId: string,
  session: AuthSession,
): Promise<{
  status: TeamStatus;
  paid: boolean;
  paymentState: PaymentHintState;
  whatsappCommunityUrl: string | null;
}> {
  await enforceRateLimit({
    scope: "payment_hint_user",
    key: session.userId,
    maxRequests: 15,
    windowSeconds: 300,
  });

  const team = await db.team.findUnique({
    where: { id: teamId },
    include: { event: { select: { whatsappCommunityUrl: true } } },
  });

  if (!team || team.leaderUserId !== session.userId) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }

  let sawAuthorizedUncaptured = false;

  if (team.status !== TeamStatus.PAID && team.status !== TeamStatus.ON_HOLD && team.status !== TeamStatus.REJECTED) {
    const activeOrder = await db.order.findFirst({
      where: {
        teamId: team.id,
        status: { in: [OrderStatus.CREATED, OrderStatus.ATTEMPTED] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (activeOrder) {
      const payments = await getRazorpayProvider().fetchOrderPayments(activeOrder.razorpayOrderId);
      const captured = payments.find((p) => p.status === "captured");
      if (captured) {
        await settleCapturedPayment({
          razorpayOrderId: captured.orderId,
          razorpayPaymentId: captured.id,
          amountPaise: captured.amountPaise,
          currency: captured.currency,
          method: captured.method,
          verifiedVia: PaymentVerifiedVia.RECONCILIATION,
        });
      } else if (payments.some((p) => p.status === "authorized")) {
        sawAuthorizedUncaptured = true;
      }
    }
  }

  const freshTeam = await db.team.findUniqueOrThrow({
    where: { id: team.id },
    select: { status: true, event: { select: { whatsappCommunityUrl: true } } },
  });

  const paid = freshTeam.status === TeamStatus.PAID;
  const paymentState: PaymentHintState = paid
    ? "paid"
    : sawAuthorizedUncaptured
      ? "authorized_pending_capture"
      : "pending";
  return {
    status: freshTeam.status,
    paid,
    paymentState,
    whatsappCommunityUrl: paid ? sanitizeCommunityUrl(freshTeam.event.whatsappCommunityUrl) : null,
  };
}

export async function getTeamReceipt(teamId: string, session: AuthSession) {
  const team = await db.team.findUnique({
    where: { id: teamId },
    include: {
      event: { select: { name: true, type: true, slug: true } },
      members: { select: { name: true, email: true, college: true, isLead: true } },
      payments: {
        where: { status: PaymentStatus.CAPTURED },
        orderBy: { paidAt: "desc" },
        take: 1,
      },
    },
  });

  if (!team) {
    throw new AppError(404, "TEAM_NOT_FOUND", "Team not found.");
  }
  const email = normalizeEmail(session.email);
  const isMember = team.members.some((m) => normalizeEmail(m.email) === email);
  if (session.role !== UserRole.SUPER_ADMIN && team.leaderUserId !== session.userId && !isMember) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to view this receipt.");
  }

  const payment = team.payments[0];
  if (!payment || team.status !== TeamStatus.PAID) {
    throw new AppError(404, "RECEIPT_UNAVAILABLE", "No verified payment receipt is available yet.");
  }

  const lead = team.members.find((m) => m.isLead);
  return {
    receiptNumber: `NS27-RCPT-${team.code}`,
    teamCode: team.code,
    teamName: team.name,
    eventName: team.event.name,
    leadName: lead?.name ?? "",
    leadCollege: lead?.college ?? "",
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: payment.razorpayPaymentId,
    amountPaise: payment.amountPaise,
    currency: payment.currency,
    method: payment.method,
    verifiedVia: payment.verifiedVia,
    paidAt: payment.paidAt?.toISOString() ?? payment.createdAt.toISOString(),
  };
}
