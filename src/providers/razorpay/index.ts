import { getEnv } from "@/lib/env";
import type { RazorpayProvider } from "@/providers/razorpay/interface";
import { RazorpayRestProvider } from "@/providers/razorpay/razorpay.provider";
import { MOCK_WEBHOOK_SECRET, MockRazorpayProvider } from "@/providers/razorpay/mock.provider";

let cachedProvider: RazorpayProvider | null = null;

export function getRazorpayProvider(): RazorpayProvider {
  if (cachedProvider) return cachedProvider;
  const env = getEnv();

  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET) {
    cachedProvider = new RazorpayRestProvider({
      keyId: env.RAZORPAY_KEY_ID,
      keySecret: env.RAZORPAY_KEY_SECRET,
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      allowLiveMode: env.NODE_ENV === "production",
    });
    return cachedProvider;
  }

  if (!env.ALLOW_MOCK_PROVIDERS) {
    throw new Error("Razorpay is not configured and mock providers are disabled.");
  }

  cachedProvider = new MockRazorpayProvider(env.RAZORPAY_WEBHOOK_SECRET || MOCK_WEBHOOK_SECRET);
  return cachedProvider;
}

export function setRazorpayProviderForTest(provider: RazorpayProvider | null): void {
  cachedProvider = provider;
}
