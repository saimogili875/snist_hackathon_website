import crypto from "node:crypto";
import path from "node:path";
import { hmacSha256Hex, timingSafeEqualStrings } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_TYPES: Record<string, { ext: "pdf" | "pptx"; mime: string }> = {
  ".pdf": { ext: "pdf", mime: "application/pdf" },
  ".pptx": {
    ext: "pptx",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  },
};

export interface ValidatedUpload {
  storageKey: string;
  extension: "pdf" | "pptx";
  mimeType: string;
  safeOriginalName: string;
  sizeBytes: number;
}

function hasPdfMagicBytes(bytes: Buffer): boolean {
  return bytes.length >= 5 && bytes.subarray(0, 5).toString("ascii") === "%PDF-";
}

function hasZipMagicBytes(bytes: Buffer): boolean {
  // PPTX is an OOXML ZIP container starting with PK\x03\x04
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export function validateSubmissionUpload(params: {
  fileName: string;
  declaredMime: string;
  bytes: Buffer;
}): ValidatedUpload {
  if (params.bytes.length === 0) {
    throw new AppError(400, "EMPTY_FILE", "Uploaded file is empty.");
  }
  if (params.bytes.length > MAX_UPLOAD_BYTES) {
    throw new AppError(413, "FILE_TOO_LARGE", "Uploaded file exceeds the 10 MB limit.");
  }

  const ext = path.extname(params.fileName).toLowerCase();
  const rule = ALLOWED_TYPES[ext];
  if (!rule) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Only PDF (.pdf) and PowerPoint (.pptx) files are allowed.");
  }

  if (params.declaredMime && params.declaredMime !== rule.mime && params.declaredMime !== "application/octet-stream") {
    throw new AppError(400, "INVALID_FILE_MIME", "Uploaded file MIME type does not match its extension.");
  }

  if (rule.ext === "pdf" && !hasPdfMagicBytes(params.bytes)) {
    throw new AppError(400, "INVALID_FILE_SIGNATURE", "File content is not a valid PDF document.");
  }
  if (rule.ext === "pptx" && !hasZipMagicBytes(params.bytes)) {
    throw new AppError(400, "INVALID_FILE_SIGNATURE", "File content is not a valid PPTX presentation.");
  }

  const safeOriginalName = path.basename(params.fileName).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120);
  const storageKey = `${crypto.randomUUID()}.${rule.ext}`;

  return {
    storageKey,
    extension: rule.ext,
    mimeType: rule.mime,
    safeOriginalName,
    sizeBytes: params.bytes.length,
  };
}

export function signFileDownloadUrl(fileKey: string, ttlSeconds = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = hmacSha256Hex(getEnv().FILE_SIGNING_SECRET, `file:${fileKey}:${exp}`);
  return `/api/files/${encodeURIComponent(fileKey)}?exp=${exp}&sig=${sig}`;
}

export function verifyFileDownloadSignature(
  fileKey: string,
  expRaw: string | null,
  sigRaw: string | null,
): boolean {
  if (!expRaw || !sigRaw) return false;
  const exp = Number.parseInt(expRaw, 10);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  const expected = hmacSha256Hex(getEnv().FILE_SIGNING_SECRET, `file:${fileKey}:${exp}`);
  return timingSafeEqualStrings(sigRaw, expected);
}
