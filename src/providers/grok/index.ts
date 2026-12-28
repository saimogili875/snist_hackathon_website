import { getEnv } from "@/lib/env";
import type { GrokProvider } from "@/providers/grok/interface";
import { GrokApiProvider } from "@/providers/grok/grok.provider";
import { MockGrokProvider } from "@/providers/grok/mock.provider";

let cached: GrokProvider | null = null;

export function getGrokProvider(): GrokProvider {
  if (cached) return cached;
  const env = getEnv();

  if (env.GROK_API_KEY) {
    cached = new GrokApiProvider({
      apiKey: env.GROK_API_KEY,
      baseUrl: env.GROK_BASE_URL,
      model: env.GROK_MODEL,
    });
    return cached;
  }

  if (!env.ALLOW_MOCK_PROVIDERS) {
    throw new Error("Grok API key is not configured and mock providers are disabled.");
  }

  cached = new MockGrokProvider();
  return cached;
}
