import { describe, expect, it, vi } from "vitest";
import { OrderStatus, TeamStatus } from "@prisma/client";
import {
  detectPaymentMismatch,
  resolveOrderStatusAfterFailure,
  resolveTeamStatusAfterCapture,
  resolveTeamStatusAfterFailure,
  resolveTeamStatusAfterRefund,
} from "@/modules/payments/state-machine";
import { createOrderRequestSchema } from "@/modules/payments/schemas";
import {
  formatAmountInr,
  sanitizeCommunityUrl,
} from "@/modules/payments/settlement";
import { renderPaymentConfirmationEmail } from "@/providers/email/templates/branded";
import { MockRazorpayProvider } from "@/providers/razorpay/mock.provider";
import { RazorpayRestProvider } from "@/providers/razorpay/razorpay.provider";

describe("payment state machine (monotonic / out-of-order safe)", () => {
  it("never moves PAID, ON_HOLD, REJECTED, or REFUNDED backwards on late failure", () => {
    expect(resolveTeamStatusAfterFailure(TeamStatus.PAID)).toBe(TeamStatus.PAID);
    expect(resolveTeamStatusAfterFailure(TeamStatus.ON_HOLD)).toBe(TeamStatus.ON_HOLD);
    expect(resolveTeamStatusAfterFailure(TeamStatus.REJECTED)).toBe(TeamStatus.REJECTED);
    expect(resolveTeamStatusAfterFailure(TeamStatus.REFUNDED)).toBe(TeamStatus.REFUNDED);
    expect(resolveTeamStatusAfterFailure(TeamStatus.PAYMENT_PENDING)).toBe(TeamStatus.INCOMPLETE);
  });

  it("preserves admin ON_HOLD / REJECTED decisions on late capture", () => {
    expect(resolveTeamStatusAfterCapture(TeamStatus.INCOMPLETE)).toBe(TeamStatus.PAID);
    expect(resolveTeamStatusAfterCapture(TeamStatus.PAYMENT_PENDING)).toBe(TeamStatus.PAID);
    expect(resolveTeamStatusAfterCapture(TeamStatus.ON_HOLD)).toBe(TeamStatus.ON_HOLD);
    expect(resolveTeamStatusAfterCapture(TeamStatus.REJECTED)).toBe(TeamStatus.REJECTED);
  });

  it("only moves PAID/ON_HOLD to REFUNDED and never reverts PAID order on failure", () => {
    expect(resolveTeamStatusAfterRefund(TeamStatus.PAID)).toBe(TeamStatus.REFUNDED);
    expect(resolveTeamStatusAfterRefund(TeamStatus.INCOMPLETE)).toBe(TeamStatus.INCOMPLETE);
    expect(resolveOrderStatusAfterFailure(OrderStatus.PAID)).toBe(OrderStatus.PAID);
    expect(resolveOrderStatusAfterFailure(OrderStatus.MISMATCH)).toBe(OrderStatus.MISMATCH);
    expect(resolveOrderStatusAfterFailure(OrderStatus.CREATED)).toBe(OrderStatus.FAILED);
  });
});

describe("payment mismatch detection & request validation", () => {
  it("detects order ID, amount, and currency mismatches strictly", () => {
    expect(
      detectPaymentMismatch({
        expectedOrderId: "order_1",
        expectedAmountPaise: 100000,
        expectedCurrency: "INR",
        paymentOrderId: "order_1",
        paymentAmountPaise: 100000,
        paymentCurrency: "INR",
      }),
    ).toBeNull();

    expect(
      detectPaymentMismatch({
        expectedOrderId: "order_1",
        expectedAmountPaise: 100000,
        expectedCurrency: "INR",
        paymentOrderId: "order_2",
        paymentAmountPaise: 100000,
        paymentCurrency: "INR",
      }),
    ).toContain("ORDER_ID_MISMATCH");

    expect(
      detectPaymentMismatch({
        expectedOrderId: "order_1",
        expectedAmountPaise: 100000,
        expectedCurrency: "INR",
        paymentOrderId: "order_1",
        paymentAmountPaise: 100,
        paymentCurrency: "INR",
      }),
    ).toContain("AMOUNT_MISMATCH");

    expect(
      detectPaymentMismatch({
        expectedOrderId: "order_1",
        expectedAmountPaise: 100000,
        expectedCurrency: "INR",
        paymentOrderId: "order_1",
        paymentAmountPaise: 100000,
        paymentCurrency: "USD",
      }),
    ).toContain("CURRENCY_MISMATCH");
  });

  it("rejects client-supplied amount, currency, or status in create-order request", () => {
    const teamId = "11111111-1111-4111-8111-111111111111";
    expect(createOrderRequestSchema.safeParse({ teamId }).success).toBe(true);
    expect(createOrderRequestSchema.safeParse({ teamId, amountPaise: 1 }).success).toBe(false);
    expect(createOrderRequestSchema.safeParse({ teamId, amount: 1 }).success).toBe(false);
    expect(createOrderRequestSchema.safeParse({ teamId, status: "PAID" }).success).toBe(false);
  });

  it("verifies raw-body HMAC signatures strictly in MockRazorpayProvider", () => {
    const provider = new MockRazorpayProvider("unit_secret_1234567890");
    const rawBody = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1"}}}}';
    const sig = provider.signWebhookBody(rawBody);
    expect(provider.verifyWebhookSignature(rawBody, sig)).toBe(true);
    // Whitespace change must invalidate raw-body HMAC!
    expect(provider.verifyWebhookSignature(`${rawBody} `, sig)).toBe(false);
    expect(provider.verifyWebhookSignature(rawBody, "forged")).toBe(false);
    expect(provider.verifyWebhookSignature(rawBody, "")).toBe(false);
  });

  it("sanitizes WhatsApp community URLs and never leaks placeholders", () => {
    expect(sanitizeCommunityUrl(null)).toBeNull();
    expect(sanitizeCommunityUrl("")).toBeNull();
    expect(sanitizeCommunityUrl("https://chat.whatsapp.com/REPLACE_ME_PLACEHOLDER")).toBeNull();
    expect(sanitizeCommunityUrl("not-a-url")).toBeNull();
    expect(sanitizeCommunityUrl("  https://chat.whatsapp.com/AbCdEf123  ")).toBe(
      "https://chat.whatsapp.com/AbCdEf123",
    );
  });

  it("formats INR amounts and renders payment confirmation email with/without community link", () => {
    expect(formatAmountInr(100000, "INR")).toBe("₹1,000");
    expect(formatAmountInr(50050, "INR")).toBe("₹500.50");

    const withLink = renderPaymentConfirmationEmail({
      leadName: "Asha",
      teamName: "Root Builders",
      teamCode: "NS27-HK-0042",
      eventName: "36-Hour National Hackathon",
      amountFormatted: "₹1,000",
      whatsappCommunityUrl: "https://chat.whatsapp.com/RealInvite123",
    });
    expect(withLink.html).toContain("Root Builders");
    expect(withLink.html).toContain("NS27-HK-0042");
    expect(withLink.html).toContain("₹1,000");
    expect(withLink.html).toContain('href="https://chat.whatsapp.com/RealInvite123"');
    expect(withLink.text).toContain("https://chat.whatsapp.com/RealInvite123");

    const withoutLink = renderPaymentConfirmationEmail({
      leadName: "Asha",
      teamName: "Root Builders",
      teamCode: "NS27-HK-0042",
      eventName: "36-Hour National Hackathon",
      amountFormatted: "₹1,000",
      whatsappCommunityUrl: null,
    });
    expect(withoutLink.html).not.toContain("Join WhatsApp Community");
    expect(withoutLink.html).not.toContain("REPLACE_ME_PLACEHOLDER");
  });

  it("reports provider mode accurately and blocks live keys outside production", async () => {
    const mock = new MockRazorpayProvider("unit_secret");
    expect(mock.isMock).toBe(true);
    expect(mock.mode).toBe("mock");

    expect(
      () =>
        new RazorpayRestProvider({
          keyId: "rzp_live_1234567890",
          keySecret: "sec",
          webhookSecret: "wh",
          allowLiveMode: false,
        }),
    ).toThrow("Live Mode keys are blocked");

    expect(
      () =>
        new RazorpayRestProvider({
          keyId: "bad_prefix_123",
          keySecret: "sec",
          webhookSecret: "wh",
        }),
    ).toThrow("Invalid Razorpay key ID prefix");

    const testProvider = new RazorpayRestProvider({
      keyId: "rzp_test_1234567890",
      keySecret: "sec",
      webhookSecret: "wh",
    });
    expect(testProvider.isMock).toBe(false);
    expect(testProvider.mode).toBe("test");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { description: "bad" } }), { status: 500 }),
    );
    await expect(
      testProvider.createOrder({ amountPaise: 100000, currency: "INR", receipt: "RCPT-1" }),
    ).rejects.toMatchObject({ statusCode: 502, code: "PAYMENT_PROVIDER_ERROR" });
    fetchSpy.mockRestore();
  });
});
