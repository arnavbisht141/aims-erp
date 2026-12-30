import "server-only";
import { Resend } from "resend";
import { logError, logInfo } from "./log";

let client: Resend | null | undefined;
function resend(): Resend | null {
  if (client === undefined)
    client = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
  return client;
}

export type OutgoingEmail = { to: string; subject: string; html: string; text: string };

/** Send one email. Without RESEND_API_KEY (local dev, tests) it logs and reports `skipped`. */
export async function sendEmail(mail: OutgoingEmail): Promise<"sent" | "skipped" | "failed"> {
  const r = resend();
  if (!r) {
    logInfo("email", `skipped (no RESEND_API_KEY): ${mail.subject}`);
    return "skipped";
  }
  try {
    const { error } = await r.emails.send({
      from: process.env.EMAIL_FROM ?? "AIMS <onboarding@resend.dev>",
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    if (error) {
      logError("email", error);
      return "failed";
    }
    return "sent";
  } catch (err) {
    logError("email", err);
    return "failed";
  }
}
