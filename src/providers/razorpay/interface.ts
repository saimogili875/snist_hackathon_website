export interface CreateOrderInput {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface ProviderOrder {
  id: string;
  amountPaise: number;
  currency: string;
  receipt: string;
  status: string;
}

export interface ProviderPayment {
  id: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  status: string;
  method?: string;
}

export type RazorpayProviderMode = "mock" | "test" | "live";

export interface RazorpayProvider {
  readonly isMock: boolean;
  readonly mode: RazorpayProviderMode;
  createOrder(input: CreateOrderInput): Promise<ProviderOrder>;
  fetchOrderPayments(orderId: string): Promise<ProviderPayment[]>;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
}
