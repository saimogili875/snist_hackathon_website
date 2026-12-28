import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getIstParts } from "@/lib/time";
import { getGrokProvider } from "@/providers/grok";
import type { AuthSession } from "@/modules/auth/session";
import {
  CHATBOT_FALLBACK_MESSAGE,
  buildGroundedSystemPrompt,
  detectPromptInjectionOrUnsafeRequest,
} from "@/modules/chatbot/guardrails";
import { loadPublicGroundingContext } from "@/modules/chatbot/grounding";

export async function answerStudentDoubt(params: {
  message: string;
  ipHash: string;
  session: AuthSession | null;
}): Promise<{ answer: string; guarded: boolean }> {
  await enforceRateLimit({
    scope: "chatbot_ip",
    key: params.ipHash,
    maxRequests: 15,
    windowSeconds: 300,
  });
  if (params.session) {
    await enforceRateLimit({
      scope: "chatbot_user",
      key: params.session.userId,
      maxRequests: 20,
      windowSeconds: 600,
    });
  }

  // Check admin toggle
  const enabledSetting = await db.setting.findUnique({
    where: { key: "chatbot.enabled" },
    select: { valueJson: true },
  });
  if (enabledSetting && enabledSetting.valueJson === false) {
    return {
      answer: "The automated assistant is currently paused. Please call 9441714975 or email navasrushti@sreenidhi.edu.in.",
      guarded: true,
    };
  }

  // Reject obvious prompt injection / exfiltration / admin-action attempts without spending API credits.
  if (detectPromptInjectionOrUnsafeRequest(params.message)) {
    return { answer: CHATBOT_FALLBACK_MESSAGE, guarded: true };
  }

  // Check global daily spend budget in USD (stored as micro-dollars: 1 USD = 1_000_000 micros).
  const dateIst = getIstParts(new Date()).dateKey;
  const budgetSetting = await db.setting.findUnique({
    where: { key: "chatbot.daily_budget_usd" },
    select: { valueJson: true },
  });
  const budgetUsd =
    typeof budgetSetting?.valueJson === "number"
      ? budgetSetting.valueJson
      : getEnv().CHATBOT_DAILY_BUDGET_USD;
  const budgetMicros = Math.max(0, Math.floor(budgetUsd * 1_000_000));

  const usageToday = await db.chatbotUsage.findUnique({
    where: { dateIst_scopeKey: { dateIst, scopeKey: "global" } },
    select: { estimatedCostMicros: true },
  });
  if (budgetMicros > 0 && (usageToday?.estimatedCostMicros ?? 0) >= budgetMicros) {
    return {
      answer: "Daily assistant limit reached. For help, please call 9441714975 or email navasrushti@sreenidhi.edu.in.",
      guarded: true,
    };
  }

  const context = await loadPublicGroundingContext();
  const systemPrompt = buildGroundedSystemPrompt(context);

  let completion;
  try {
    completion = await getGrokProvider().complete({
      systemPrompt,
      userMessage: params.message,
      maxOutputTokens: 256,
    });
  } catch {
    return { answer: CHATBOT_FALLBACK_MESSAGE, guarded: true };
  }

  await db.chatbotUsage.upsert({
    where: { dateIst_scopeKey: { dateIst, scopeKey: "global" } },
    update: {
      requestsCount: { increment: 1 },
      tokensIn: { increment: completion.tokensIn },
      tokensOut: { increment: completion.tokensOut },
      estimatedCostMicros: { increment: completion.estimatedCostMicros },
    },
    create: {
      dateIst,
      scopeKey: "global",
      requestsCount: 1,
      tokensIn: completion.tokensIn,
      tokensOut: completion.tokensOut,
      estimatedCostMicros: completion.estimatedCostMicros,
    },
  });

  // Defense-in-depth: scrub accidental secret-looking strings if model ever echoed one.
  const safeAnswer = /sk-|xai-|argon2id|postgresql:\/\//i.test(completion.text)
    ? CHATBOT_FALLBACK_MESSAGE
    : completion.text;

  return { answer: safeAnswer, guarded: false };
}
