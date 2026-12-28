type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /password|passhash|otp|token|secret|authorization|cookie|signature|api[-_]?key|phone|mobile|email/i;

const PHONE_VALUE_PATTERN = /(?<![a-f0-9-])\+?\d[\d\s\-()]{8,}\d(?![a-f0-9-])/gi;

function redactValue(key: string, value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (SENSITIVE_KEY_PATTERN.test(key)) {
    return "[REDACTED]";
  }
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.replace(PHONE_VALUE_PATTERN, "[REDACTED_NUMBER]");
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message.replace(PHONE_VALUE_PATTERN, "[REDACTED_NUMBER]"),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(key, item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactValue(k, v, depth + 1);
    }
    return out;
  }
  return "[UNSERIALIZABLE]";
}

export function sanitizeForLog(input: Record<string, unknown>): Record<string, unknown> {
  return redactValue("root", input, 0) as Record<string, unknown>;
}

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const configured = (process.env.LOG_LEVEL as LogLevel | undefined) ?? "info";
  const minRank = LEVEL_RANK[configured] ?? LEVEL_RANK.info;
  if (LEVEL_RANK[level] < minRank) return;

  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message.replace(PHONE_VALUE_PATTERN, "[REDACTED_NUMBER]"),
    ...(meta ? sanitizeForLog(meta) : {}),
  };

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.warn(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit("debug", message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit("warn", message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit("error", message, meta),
};
