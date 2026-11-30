import { makeSignature } from "better-auth/crypto";
import { createApp } from "../server/app.js";
import { createAuth } from "../server/auth.js";
import { connect, migrate } from "../server/db/client.js";
import { beforeAll, afterAll } from "vitest";
const db = connect("", "memory://");
const auth = createAuth(db);
const app = createApp(db, auth, null);
async function person(name: string, email: string) {
  const ctx = await auth.$context;
  const user = await ctx.internalAdapter.createUser(
    {
      name,
      email,
      emailVerified: true,
    },
    { method: "test" },
  );
  const session = await ctx.internalAdapter.createSession(user.id);
  const cookie =
    ctx.authCookies.sessionToken.name +
    "=" +
    session.token +
    "." +
    (await makeSignature(session.token, ctx.secret));
  return {
    cookie,
    userId: user.id,
    request: (path: string, method = "GET", body?: unknown) =>
      app.request("/api/" + path, {
        method,
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
  };
}
beforeAll(() => migrate(db), 30000);
afterAll(async () => {
  if (db.kind === "pglite") await db.client.$client.close();
});
export { app, auth, db, person };
