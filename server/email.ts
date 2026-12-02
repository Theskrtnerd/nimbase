import { env } from "./env.js";
export function inviteMessage(
  email: string,
  inviter: string,
  workspace: string,
  token: string,
) {
  const clean = (value: string) =>
    value
      .replace(/[\s\p{Cc}]+/gu, " ")
      .trim()
      .slice(0, 60);
  inviter = clean(inviter);
  workspace = clean(workspace);
  const link = new URL("/join/" + token, env.APP_URL).href;
  const line = inviter + " invited you to join " + workspace + " on Nimbase.";
  const expiry = "This link works once and expires in 7 days.";
  return actionMessage(
    email,
    inviter + " invited you to " + workspace + " on Nimbase",
    "Join " + workspace,
    link,
    expiry,
    line,
  );
}
export function signInMessage(email: string, link: string) {
  return actionMessage(
    email,
    "Your Nimbase sign-in link",
    "Sign in to Nimbase",
    link,
    "This link works once and expires in 10 minutes. If you did not ask for it, ignore this email.",
  );
}
function actionMessage(
  email: string,
  subject: string,
  action: string,
  link: string,
  expiry: string,
  line?: string,
) {
  const escape = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  return {
    to: [email],
    subject,
    text: [line ?? action, link, expiry].join("\n"),
    html:
      '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171717">' +
      (line ? "<p>" + escape(line) + "</p>" : "") +
      '<p><a style="display:inline-block;background:#171717;color:#ffffff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:500" href="' +
      escape(link) +
      '">' +
      escape(action) +
      '</a></p><p style="color:#66707e;font-size:13px">' +
      expiry +
      "</p></div>",
  };
}
export type Sender = (
  message: Omit<ReturnType<typeof actionMessage>, "html"> & { html?: string },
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
