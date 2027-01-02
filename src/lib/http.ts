import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { toPublicErrorPayload } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { hashPiiForLookup } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      const hopsRaw = Number(process.env.TRUSTED_PROXY_HOPS ?? "1");
      const hops = Number.isInteger(hopsRaw) && hopsRaw >= 1 ? hopsRaw : 1;
      const idx = Math.max(0, parts.length - hops);
      const trusted = parts[idx];
      if (trusted) return trusted;
    }
  }
  return request.headers.get("x-real-ip")?.trim() || "127.0.0.1";
}

export function getClientIpHash(request: Request): string {
  return hashPiiForLookup(getEnv().PII_HASH_PEPPER, getClientIp(request));
}

export function handleApiError(err: unknown, requestId?: string): NextResponse {
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Please check the submitted fields.",
          issues: err.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }

  const { statusCode, body } = toPublicErrorPayload(err);
  if (statusCode >= 500) {
    logger.error("Unhandled API error", {
      requestId,
      err: err instanceof Error ? err : new Error("Unknown error"),
    });
  }
  return NextResponse.json(body, { status: statusCode });
}
