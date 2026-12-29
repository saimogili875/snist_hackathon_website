function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Black-and-gold HTML email frame for NavaSrushti'27 transactional & campaign emails.
 */
export function renderBrandedEmail(params: {
  title: string;
  bodyHtml: string;
  bodyText: string;
}): { html: string; text: string } {
  const safeTitle = escapeHtml(params.title);
  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background-color:#000000;color:#F2EDE1;font-family:Georgia,serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#000000;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background-color:#0B0B0A;border:1px solid #7D6530;padding:32px;">
          <tr>
            <td style="border-bottom:1px solid #29241B;padding-bottom:16px;">
              <div style="font-size:26px;font-weight:bold;color:#D4AF5A;letter-spacing:0.5px;">NavaSrushti'27</div>
              <div style="font-family:system-ui,sans-serif;font-size:11px;letter-spacing:2px;color:#9E9583;text-transform:uppercase;margin-top:4px;">Where Ideas Take Root &middot; SNIST Hyderabad</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 0;font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#F2EDE1;">
              <h1 style="margin:0 0 12px 0;font-family:Georgia,serif;font-size:22px;color:#E7C97C;">${safeTitle}</h1>
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #29241B;padding-top:16px;font-family:system-ui,sans-serif;font-size:12px;color:#9E9583;">
              Help: 9441714975 &middot; navasrushti@sreenidhi.edu.in<br/>
              All times in Asia/Kolkata (IST).
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `NavaSrushti'27 — Where Ideas Take Root\n\n${params.title}\n\n${params.bodyText}\n\n---\nHelp: 9441714975 | navasrushti@sreenidhi.edu.in`;
  return { html, text };
}

export function renderOtpEmail(params: { purposeLabel: string; code: string; expiresMinutes: number }) {
  const safePurpose = escapeHtml(params.purposeLabel);
  const safeCode = escapeHtml(params.code);
  return renderBrandedEmail({
    title: params.purposeLabel,
    bodyHtml: `
      <p style="margin:0 0 16px 0;color:#C2B9A5;">Use the verification code below for ${safePurpose}. This code expires in ${params.expiresMinutes} minutes and allows at most 5 attempts.</p>
      <div style="margin:16px 0;padding:16px;background-color:#12110F;border:1px solid #7D6530;text-align:center;font-family:ui-monospace,monospace;font-size:28px;letter-spacing:8px;color:#E7C97C;font-weight:bold;">
        ${safeCode}
      </div>
      <p style="margin:16px 0 0 0;color:#9E9583;font-size:12px;">If you did not request this code, you can safely ignore this email. Never share your OTP with anyone.</p>
    `,
    bodyText: `Use the verification code ${params.code} for ${params.purposeLabel}. It expires in ${params.expiresMinutes} minutes (max 5 attempts). Never share your OTP with anyone.`,
  });
}

export function renderPaymentConfirmationEmail(params: {
  leadName: string;
  teamName: string;
  teamCode: string;
  eventName: string;
  amountFormatted?: string;
  isFree?: boolean;
  whatsappCommunityUrl?: string | null;
}) {
  const safeLead = escapeHtml(params.leadName);
  const safeTeam = escapeHtml(params.teamName);
  const safeCode = escapeHtml(params.teamCode);
  const safeEvent = escapeHtml(params.eventName);
  const isFree = params.isFree === true;
  const safeAmount = escapeHtml(params.amountFormatted ?? "");
  const safeCommunityUrl = params.whatsappCommunityUrl ? escapeHtml(params.whatsappCommunityUrl) : null;

  const communityHtml = safeCommunityUrl
    ? `<div style="margin:20px 0;padding:16px;background-color:#12110F;border:1px solid #7D6530;">
        <p style="margin:0 0 10px 0;color:#E7C97C;font-weight:bold;">Official Event WhatsApp Community</p>
        <p style="margin:0 0 12px 0;color:#C2B9A5;font-size:13px;">Join the participant community for schedule updates and announcements:</p>
        <a href="${safeCommunityUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;background-color:#D4AF5A;color:#000000;text-decoration:none;font-weight:bold;font-size:13px;border-radius:2px;">Join WhatsApp Community</a>
      </div>`
    : "";

  const communityText = params.whatsappCommunityUrl
    ? `\nOfficial WhatsApp Community: ${params.whatsappCommunityUrl}\n`
    : "";

  const introHtml = isFree
    ? `Your team registration for <strong style="color:#E7C97C;">${safeEvent}</strong> is confirmed.`
    : `Your payment has been verified and your team registration for <strong style="color:#E7C97C;">${safeEvent}</strong> is now confirmed.`;

  const introText = isFree
    ? `Your team registration for ${params.eventName} is confirmed.`
    : `Your payment has been verified and your team registration for ${params.eventName} is confirmed.`;

  const amountRowHtml = isFree
    ? ""
    : `<tr><td style="color:#9E9583;">Amount Paid</td><td><strong>${safeAmount}</strong></td></tr>`;

  const amountLineText = isFree ? "" : `Amount Paid: ${params.amountFormatted ?? ""}\n`;

  return renderBrandedEmail({
    title: `Registration Confirmed — ${params.teamCode}`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;color:#F2EDE1;">Hello ${safeLead},</p>
      <p style="margin:0 0 16px 0;color:#C2B9A5;">${introHtml}</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="margin:16px 0;background-color:#12110F;border:1px solid #29241B;font-size:13px;color:#F2EDE1;">
        <tr><td style="color:#9E9583;width:130px;">Team Name</td><td><strong>${safeTeam}</strong></td></tr>
        <tr><td style="color:#9E9583;">Team ID</td><td><strong style="color:#E7C97C;">${safeCode}</strong></td></tr>
        ${amountRowHtml}
      </table>
      ${communityHtml}
      <p style="margin:16px 0 0 0;color:#9E9583;font-size:12px;">You can also view your team QR and dashboard details by signing in on the NavaSrushti'27 portal.</p>
    `,
    bodyText: `Hello ${params.leadName},\n\n${introText}\n\nTeam Name: ${params.teamName}\nTeam ID: ${params.teamCode}\n${amountLineText}${communityText}\nSign in to the NavaSrushti'27 portal to view your dashboard and QR.`,
  });
}
