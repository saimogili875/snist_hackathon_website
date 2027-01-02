import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getClientIp } from "@/lib/http";

describe("Hardening regressions (unit)", () => {
  it("reads the trusted proxy hop from X-Forwarded-For instead of the forged leftmost IP", () => {
    const req = new Request("https://navasrushti.in/api/auth/login", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 198.51.100.42",
      },
    });
    expect(getClientIp(req)).toBe("198.51.100.42");
  });

  it("uses strict npm ci without || npm install fallback in Dockerfile", () => {
    const dockerfile = fs.readFileSync(path.resolve(process.cwd(), "Dockerfile"), "utf8");
    expect(dockerfile).toContain("RUN npm ci");
    expect(dockerfile).not.toContain("npm ci || npm install");
  });
});
