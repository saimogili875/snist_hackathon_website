import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().optional(),

  SESSION_SECRET: z.string().min(32),
  OTP_PEPPER: z.string().min(32),
  CSRF_SECRET: z.string().min(32),
  QR_SIGNING_SECRET: z.string().min(32),
  FILE_SIGNING_SECRET: z.string().min(32),
  PII_HASH_PEPPER: z.string().min(32),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  PRIVATE_STORAGE_DIR: z.string().default("./storage/private"),

  ALLOW_MOCK_PROVIDERS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  UPI_VPA: z.string().trim().min(3).optional(),
  UPI_PAYEE_NAME: z.string().trim().min(2).optional(),

  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),

  EMAIL_PROVIDER: z
    .enum(["auto", "gmail_api", "brevo", "smtp", "mock"])
    .default("auto"),
  EMAIL_FROM: z.string().email().default("navasrushti@sreenidhi.edu.in"),
  GMAIL_SENDER_EMAIL: z.string().email().optional(),
  GMAIL_REFRESH_TOKEN: z.string().optional(),
  GMAIL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  BREVO_API_KEY: z.string().optional(),
  BREVO_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_DAILY_QUOTA: z.coerce.number().int().positive().default(500),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),

  GROK_API_KEY: z.string().optional(),
  GROK_BASE_URL: z.string().url().default("https://api.x.ai/v1"),
  GROK_MODEL: z.string().default("grok-3-mini"),
  CHATBOT_DAILY_BUDGET_USD: z.coerce.number().nonnegative().default(5),

  PG_BOSS_SCHEMA: z.string().default("pgboss"),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function parseEnv(raw: NodeJS.ProcessEnv): ServerEnv {
  const result = serverEnvSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const env = result.data;
  if (env.NODE_ENV === "production" && env.ALLOW_MOCK_PROVIDERS) {
    throw new Error("ALLOW_MOCK_PROVIDERS cannot be true in production.");
  }
  if (env.NODE_ENV === "production" && (!env.UPI_VPA || !env.UPI_PAYEE_NAME)) {
    throw new Error("UPI_VPA and UPI_PAYEE_NAME are required in production.");
  }
  return env;
}

export function getEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function getAllowedOrigins(env: ServerEnv = getEnv()): string[] {
  return env.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}
