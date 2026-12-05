import "server-only";
import { publicAssetOrigin } from "@/lib/hosts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function loginCodeEmail(opts: {
  name: string;
  code: string;
  minutes: number;
  device: string;
  ip: string | null;
  businessName: string;
}) {
  const logo = `${publicAssetOrigin()}/brand/logo.png`;
  const digits = opts.code.split("");
  const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });
  const subject = `${opts.code} is your ${opts.businessName} sign-in code`;

  const text = [
    `Hi ${opts.name},`,
    ``,
    `Your sign-in code is: ${opts.code}`,
    `It expires in ${opts.minutes} minutes and can only be used once.`,
    ``,
    `Requested from ${opts.device}${opts.ip ? ` (${opts.ip})` : ""} at ${when}.`,
    `If this wasn't you, don't share the code — tell the owner and change your password.`,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="dark light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#0d0d0f;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <div style="display:none;max-height:0;overflow:hidden;">Your code is ${opts.code}. It expires in ${opts.minutes} minutes.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0d0d0f;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#17171a;border:1px solid #2a2a2e;border-radius:18px;overflow:hidden;">
        <tr><td style="height:4px;background:#f56404;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:28px 32px 8px;">
          <img src="${logo}" width="220" alt="${esc(opts.businessName)}" style="display:block;width:220px;max-width:100%;height:auto;border:0;">
        </td></tr>
        <tr><td style="padding:16px 32px 0;">
          <p style="margin:0 0 6px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#f56404;font-weight:700;">Sign-in code</p>
          <p style="margin:0 0 22px;font-size:16px;line-height:1.5;color:#c9c9cf;">Hi ${esc(opts.name)}, enter this code on the till to finish signing in.</p>
        </td></tr>
        <tr><td align="center" style="padding:0 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            ${digits
              .map(
                (d, i) =>
                  `<td style="padding:0 ${i === 2 ? "10px" : "3px"} 0 3px;"><div style="width:46px;height:58px;line-height:58px;text-align:center;background:#0d0d0f;border:1px solid #33333a;border-radius:12px;font-family:Consolas,Menlo,monospace;font-size:30px;font-weight:700;color:#ffffff;">${d}</div></td>`,
              )
              .join("")}
          </tr></table>
        </td></tr>
        <tr><td style="padding:22px 32px 8px;">
          <p style="margin:0;font-size:14px;line-height:1.6;color:#a1a1aa;">Expires in <strong style="color:#f4f4f5;">${opts.minutes} minutes</strong> and works once.</p>
        </td></tr>
        <tr><td style="padding:8px 32px 28px;">
          <div style="border-top:1px solid #2a2a2e;padding-top:16px;font-size:12px;line-height:1.6;color:#7a7a83;">
            Requested from ${esc(opts.device)}${opts.ip ? ` · ${esc(opts.ip)}` : ""} · ${esc(when)}<br>
            Not you? Don't share this code. Tell the owner and change your password.
          </div>
        </td></tr>
      </table>
      <p style="margin:18px 0 0;font-size:11px;color:#55555c;">${esc(opts.businessName)} · Point of sale security</p>
    </td></tr>
  </table>
</body></html>`;

  return { subject, html, text };
}
