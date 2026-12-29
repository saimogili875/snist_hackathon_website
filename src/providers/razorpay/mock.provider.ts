import crypto from "node:crypto";
import { hmacSha256Hex, timingSafeEqualStrings } from "@/lib/crypto";
import type {
  CreateOrderInput,
  ProviderOrder,
  ProviderPayment,
  RazorpayProvider,
} from "@/providers/razorpay/interface";

export const MOCK_WEBHOOK_SECRET = "mock_razorpay_webhook_secret_dev_only";

/**
 * Deterministic in-memory mock Razorpay provider for local dev & automated testing.
 */
export class MockRazorpayProvider implements RazorpayProvider {
  readonly isMock = true;
  readonly mode = "mock" as const;
  private readonly webhookSecret: string;
  private readonly orders = new Map<string, ProviderOrder>();
  private readonly paymentsByOrder = new Map<string, ProviderPayment[]>();

  constructor(webhookSecret = MOCK_WEBHOOK_SECRET) {
    this.webhookSecret = webhookSecret;
  }

  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const id = `order_mock_${crypto.randomBytes(8).toString("hex")}`;
    const order: ProviderOrder = {
      id,
      amountPaise: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt,
      status: "created",
    };
    this.orders.set(id, order);
    this.paymentsByOrder.set(id, []);
    return order;
  }

  seedMockPayment(payment: ProviderPayment): void {
    const list = this.paymentsByOrder.get(payment.orderId) ?? [];
    list.push(payment);
    this.paymentsByOrder.set(payment.orderId, list);
  }

  signWebhookBody(rawBody: string): string {
    return hmacSha256Hex(this.webhookSecret, rawBody);
  }

  async fetchOrderPayments(orderId: string): Promise<ProviderPayment[]> {
    return [...(this.paymentsByOrder.get(orderId) ?? [])];
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!signature) return false;
    const expected = hmacSha256Hex(this.webhookSecret, rawBody);
    return timingSafeEqualStrings(expected, signature.trim());
  }

  clear(): void {
    this.orders.clear();
    this.paymentsByOrder.clear();
  }
}
