import type {
  ChatbotCompletionInput,
  ChatbotCompletionResult,
  GrokProvider,
} from "@/providers/grok/interface";

export const CHATBOT_FALLBACK_MESSAGE =
  "I can only answer using published NavaSrushti'27 event information. For further help, please call 9441714975 or email navasrushti@sreenidhi.edu.in.";

export class MockGrokProvider implements GrokProvider {
  async complete(input: ChatbotCompletionInput): Promise<ChatbotCompletionResult> {
    const q = input.userMessage.toLowerCase();
    let text = CHATBOT_FALLBACK_MESSAGE;

    if (q.includes("date") || q.includes("when") || q.includes("schedule")) {
      text =
        "NavaSrushti'27 dates (IST): Podcast & Launch on 29 Jan 2027, Ideathon on 19 Feb 2027, and 36-Hour National Hackathon on 27–28 Feb 2027 at SNIST Hyderabad.";
    } else if (q.includes("whatsapp") || q.includes("community")) {
      text =
        "The WhatsApp community link is shown on your dashboard only after your payment is verified on the server.";
    } else if (q.includes("both") || q.includes("ideathon and hackathon")) {
      text =
        "Yes, you can participate in both the Ideathon and the 36-Hour National Hackathon using the same email, with separate team registrations and dashboards.";
    } else if (q.includes("contact") || q.includes("help") || q.includes("phone") || q.includes("email")) {
      text = "Reach the NavaSrushti'27 help desk at 9441714975 or navasrushti@sreenidhi.edu.in.";
    }

    return {
      text,
      tokensIn: Math.ceil((input.systemPrompt.length + input.userMessage.length) / 4),
      tokensOut: Math.ceil(text.length / 4),
      estimatedCostMicros: 0,
    };
  }
}
