import { env } from "./env.js";
export function inviteMessage(
  email: string,
  inviter: string,
  workspace: string,
  token: string,
) {
  const link = new URL("/join/" + token, env.APP_URL).href;
  const line = inviter + " invited you to join " + workspace + " on Nimbase.";
  const expiry = "This link works once and expires in 7 days.";
  const escape = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  return {
    to: [email],
    subject: inviter + " invited you to " + workspace + " on Nimbase",
    text: [line, link, expiry].join("\n"),
    html:
      '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171717"><p>' +
      escape(line) +
      '</p><p><a style="display:inline-block;background:#171717;color:#ffffff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:500" href="' +
      escape(link) +
      '">Join ' +
      escape(workspace) +
      '</a></p><p style="color:#66707e;font-size:13px">' +
      expiry +
      "</p></div>",
  };
}
export type Sender = (
  message: ReturnType<typeof inviteMessage>,
) => Promise<void>;
export const sendEmail: Sender | null =
  env.RESEND_API_KEY && env.EMAIL_FROM
    ? async (message) => {
        const result = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.RESEND_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ from: env.EMAIL_FROM, ...message }),
          signal: AbortSignal.timeout(10000),
        });
        if (!result.ok) throw new Error("Email delivery failed.");
      }
    : null;
