import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { SITE } from "@/lib/site";

/**
 * Transactional email for the decisions a driver may not be in the app to see — approval and
 * rejection. Optional by design: with no SMTP_* configured the app logs and carries on, because
 * a mail outage must never block an operations decision.
 */
let transport: Transporter | null | undefined;

function mailer() {
  if (transport !== undefined) return transport;
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return (transport = null);
  const port = Number(process.env.SMTP_PORT ?? 465);
  return (transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  }));
}

export const emailEnabled = () => mailer() !== null;

export async function sendEmail(msg: { to: string; subject: string; intro: string; link?: string }) {
  const t = mailer();
  if (!t) {
    console.warn("[email] SMTP is not configured; skipping", msg.subject);
    return { sent: false, reason: "not_configured" as const };
  }
  const url = msg.link ? new URL(msg.link, SITE.url).toString() : null;
  const info = await t.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: msg.to,
    subject: msg.subject,
    text: `${msg.intro}${url ? `\n\n${url}` : ""}\n\n— LogiPulse Operations`,
    html: render(msg.subject, msg.intro, url),
  });
  return { sent: true as const, messageId: info.messageId };
}

/** Plain, inline-styled HTML: mail clients strip stylesheets, and this has to survive that. */
function render(subject: string, intro: string, url: string | null) {
  const body = intro
    .split("\n\n")
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2b3038">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#f4f5f6;padding:28px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e3e6ea;border-radius:14px" cellpadding="0" cellspacing="0">
      <tr><td style="padding:22px 26px 6px">
        <p style="margin:0;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#6f7781">LogiPulse</p>
        <h1 style="margin:8px 0 16px;font-size:19px;line-height:1.3;color:#14181d">${escapeHtml(subject)}</h1>
      </td></tr>
      <tr><td style="padding:0 26px 8px">${body}</td></tr>
      ${
        url
          ? `<tr><td style="padding:8px 26px 24px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#14181d;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:9px">Open LogiPulse</a></td></tr>`
          : ""
      }
      <tr><td style="padding:14px 26px 20px;border-top:1px solid #eceef1">
        <p style="margin:0;font-size:12px;color:#8a919b">You received this because you have a LogiPulse driver account.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
