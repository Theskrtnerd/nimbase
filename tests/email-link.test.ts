import { expect, test, vi } from "vitest";
import { google } from "better-auth/social-providers";
import { createApp } from "../server/app.js";
import { createAuth } from "../server/auth.js";
import type { Sender } from "../server/email.js";
import { db } from "./app.js";

const origin = "http://localhost:5173";
function setup(sender: Sender | null, ip: string) {
  const auth = createAuth(db, undefined, sender);
  const app = createApp(db, auth, sender);
  const post = (path: string, body: unknown) =>
    app.request("/api/auth/" + path, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify(body),
    });
  const requestLink = (email: string, callbackURL = "/") =>
    post("sign-in/magic-link", { email, callbackURL, errorCallbackURL: "/" });
  return { app, auth, post, requestLink };
}

test.each([
  ["/", "192.0.2.11"],
  ["/join/invite", "192.0.2.12"],
  ["/login?client_id=fern&sig=a%2Bb", "192.0.2.13"],
])("sends a one-use link returning to %s", async (callbackURL, ip) => {
  const sender = vi.fn<Sender>();
  const { app, requestLink } = setup(sender, ip);
  const email = "reed@vale.example";
  expect(await (await app.request("/api/session")).json()).toMatchObject({
    emailLink: "email",
  });
  expect(await (await requestLink(email, callbackURL)).json()).toEqual({
    status: true,
  });
  const [message] = sender.mock.calls[0];
  const [action, url, expiry] = message.text.split("\n");
  expect(message).toMatchObject({
    to: [email],
    subject: "Your Nimbase sign-in link",
  });
  expect(action).toBe("Sign in to Nimbase");
  expect(expiry).toBe(
    "This link works once and expires in 10 minutes. If you did not ask for it, ignore this email.",
  );
  expect(message.html).toContain(action);
  expect(message.html).toContain(expiry);
  expect(message.html?.match(/<a /g)).toHaveLength(1);
  const headers = { "x-forwarded-for": ip };
  const used = await app.request(url, { headers });
  expect(used.headers.get("location")).toBe(origin + callbackURL);
  const cookie = used.headers.get("set-cookie")!.split(";")[0];
  expect(
    await (await app.request("/api/session", { headers: { cookie } })).json(),
  ).toMatchObject({ user: { email, name: "reed" } });
  expect((await app.request(url, { headers })).headers.get("location")).toBe(
    origin + "/?error=INVALID_TOKEN",
  );
});
test("logs the link, expires it after ten minutes and limits delivery per client", async () => {
  const { app, requestLink } = setup(null, "192.0.2.2");
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    for (let i = 0; i < 5; i++)
      expect((await requestLink("fern@vale.example")).status).toBe(200);
    expect(
      (await setup(null, "192.0.2.2").requestLink("elm@vale.example")).status,
    ).toBe(429);
    expect(log).toHaveBeenCalledTimes(5);
    const line = log.mock.calls[0][0];
    expect(line).toMatch(/^Sign-in link for fern@vale\.example: http:/);
    const url = new URL(line.split(": ")[1]);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 601000);
    expect((await app.request(url.href)).headers.get("location")).toBe(
      origin + "/?error=INVALID_TOKEN",
    );
    url.searchParams.set("token", "unknown");
    expect((await app.request(url.href)).headers.get("location")).toBe(
      origin + "/?error=INVALID_TOKEN",
    );
  } finally {
    vi.useRealTimers();
    log.mockRestore();
  }
});

test.each([true, false])(
  "reuses the verified account with social first set to %s",
  async (socialFirst) => {
    const sender = vi.fn<Sender>();
    const { app, auth, post, requestLink } = setup(sender, "192.0.2.3");
    const email = (socialFirst ? "leaf" : "brook") + "@vale.example";
    const context = await auth.$context;
    context.socialProviders.push({
      ...google({
        clientId: "sample",
        clientSecret: "sample",
        verifyIdToken: async () => true,
      }),
      getUserInfoFromIdToken: async () => ({
        user: { email, emailVerified: true, name: "Vale" },
        data: { sub: email },
      }),
    });
    async function social() {
      const res = await post("sign-in/social", {
        provider: "google",
        idToken: { token: "sample" },
      });
      expect(res.status).toBe(200);
      return (await res.json()).user.id;
    }
    async function link() {
      await requestLink(email);
      const res = await app.request(
        sender.mock.calls[0][0].text.split("\n")[1],
      );
      const cookie = res.headers.get("set-cookie")!.split(";")[0];
      return (
        await (
          await app.request("/api/session", { headers: { cookie } })
        ).json()
      ).user.id;
    }
    const first = socialFirst ? await social() : await link();
    expect(socialFirst ? await link() : await social()).toBe(first);
  },
);
