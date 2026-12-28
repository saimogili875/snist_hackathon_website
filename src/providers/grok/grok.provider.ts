import { AppError } from "@/lib/errors";
import type {
  ChatbotCompletionInput,
  ChatbotCompletionResult,
  GrokProvider,
} from "@/providers/grok/interface";

export class GrokApiProvider implements GrokProvider {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(config: { apiKey: string; baseUrl: string; model: string }) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.model = config.model;
  }

  async complete(input: ChatbotCompletionInput): Promise<ChatbotCompletionResult> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        max_tokens: input.maxOutputTokens,
        messages: [
          { role: "system", content: input.systemPrompt },
          { role: "user", content: input.userMessage },
        ],
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      throw new AppError(502, "CHATBOT_PROVIDER_ERROR", "Assistant is temporarily unavailable.");
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new AppError(502, "CHATBOT_EMPTY", "Assistant returned an empty response.");
    }

    const tokensIn = data.usage?.prompt_tokens ?? 0;
    const tokensOut = data.usage?.completion_tokens ?? 0;
    // Conservative estimate: $0.30 / 1M input tokens, $0.50 / 1M output tokens
    const estimatedCostMicros = Math.ceil(tokensIn * 0.3 + tokensOut * 0.5);

    return { text, tokensIn, tokensOut, estimatedCostMicros };
  }
}
