export interface ChatbotCompletionInput {
  systemPrompt: string;
  userMessage: string;
  maxOutputTokens: number;
}

export interface ChatbotCompletionResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  estimatedCostMicros: number;
}

export interface GrokProvider {
  complete(input: ChatbotCompletionInput): Promise<ChatbotCompletionResult>;
}
