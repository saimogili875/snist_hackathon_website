import { hmacSha256Hex, timingSafeEqualStrings } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import type {
  CreateOrderInput,
  ProviderOrder,
  ProviderPayment,
  RazorpayProvider,
} from "@/providers/razorpay/interface";

interface RazorpayApiOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

interface RazorpayApiPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
}

export class RazorpayRestProvider implements RazorpayProvider {
  readonly isMock = false;
  readonly mode: "test" | "live";
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private readonly authHeader: string;

  constructor(config: {
    keyId: string;
    keySecret: string;
    webhookSecret: string;
    allowLiveMode?: boolean;
  }) {
    this.keyId = config.keyId;
    this.keySecret = config.keySecret;
    this.webhookSecret = config.webhookSecret;
    if (this.keyId.startsWith("rzp_test_")) {
      this.mode = "test";
    } else if (this.keyId.startsWith("rzp_live_")) {
      if (!config.allowLiveMode) {
        throw new Error("Razorpay Live Mode keys are blocked outside production.");
      }
      this.mode = "live";
    } else {
      throw new Error("Invalid Razorpay key ID prefix. Expected rzp_test_ or rzp_live_.");
    }
    this.authHeader = `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`;
  }

  async createOrder(input: CreateOrderInput): Promise<ProviderOrder> {
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: this.authHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        notes: input.notes ?? {},
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Unable to initialize payment order. Please retry.");
    }

    const data = (await res.json()) as RazorpayApiOrder;
    return {
      id: data.id,
      amountPaise: data.amount,
      currency: data.currency,
      receipt: data.receipt,
      status: data.status,
    };
  }

  async fetchOrderPayments(orderId: string): Promise<ProviderPayment[]> {
    const res = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`,
      {
        headers: { Authorization: this.authHeader },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!res.ok) {
      throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Unable to verify payment status with provider.");
    }

    const data = (await res.json()) as { items?: RazorpayApiPayment[] };
    return (data.items ?? []).map((p) => ({
      id: p.id,
      orderId: p.order_id,
      amountPaise: p.amount,
      currency: p.currency,
      status: p.status,
      method: p.method,
    }));
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!signature || !this.webhookSecret) return false;
    const expected = hmacSha256Hex(this.webhookSecret, rawBody);
    return timingSafeEqualStrings(expected, signature.trim());
  }
}
