import { expect, test } from "@playwright/test";

test.describe("Landing page & security headers", () => {
  test("renders NavaSrushti'27 with events in exact spec order and CSP headers", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const response = await page.goto("/");
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);

    // Security headers check
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");

    // Brand heading & theme
    await expect(page.getByRole("heading", { level: 1, name: "NavaSrushti'27" })).toBeVisible();
    await expect(page.getByText("Where Ideas Take Root").first()).toBeVisible();
    await expect(page.getByText("9441714975").first()).toBeVisible();
    await expect(page.getByText("navasrushti@sreenidhi.edu.in").first()).toBeVisible();

    // Events strictly ordered: Podcast, Ideathon, Hackathon
    const eventHeadings = await page.locator("#events ol li h3").allTextContents();
    expect(eventHeadings).toEqual([
      "Podcast & Launch",
      "Ideathon",
      "36-Hour National Hackathon",
    ]);

    // Never leak WhatsApp community URL on public page
    const bodyText = await page.content();
    expect(bodyText).not.toContain("chat.whatsapp.com");

    // Keyboard skip link is reachable first
    await page.keyboard.press("Tab");
    const focusedText = await page.evaluate(() => document.activeElement?.textContent?.trim());
    expect(focusedText).toBe("Skip to main content");

    expect(consoleErrors).toEqual([]);
  });
});
