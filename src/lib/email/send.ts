import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";

type Mail = { to: string; subject: string; html: string; text: string };

export type SendResult = { ok: true } | { ok: false; message: string };

/**
 * Sends through Resend. In development without RESEND_API_KEY the email is
 * printed to the server console instead, so you can sign in locally.
 */
export async function sendEmail(mail: Mail): Promise<SendResult> {
  const key = env.resendApiKey;
  if (!key) {
    if (env.isProduction) {
      return { ok: false, message: "Email isn't set up yet (RESEND_API_KEY is missing). Ask the owner." };
    }
    console.info(`\n[dev email] to ${mail.to}: ${mail.subject}\n${mail.text}\n`);
    return { ok: true };
  }
  try {
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from: env.emailFrom,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    if (error) {
      console.error("[email] Resend error", error.name, error.message);
      return { ok: false, message: "We couldn't send the email just now. Try again in a minute." };
    }
    return { ok: true };
  } catch (e) {
    console.error("[email] send failed", e);
    return { ok: false, message: "We couldn't send the email just now. Check the internet connection." };
  }
}
