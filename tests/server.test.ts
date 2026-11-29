import { env } from "../server/env.js";
import { devAuthEnabled } from "../server/dev-sign-in.js";
import { beforeAll, afterAll, expect, test } from "vitest";
import { makeSignature } from "better-auth/crypto";
import { createApp } from "../server/app.js";
import { createAuth } from "../server/auth.js";
import { connect, migrate } from "../server/db/client.js";
import { blob, skillVersion } from "../server/db/schema.js";
import { saveSkill, readSkill } from "../server/skills.js";
import * as api from "../shared/skills.js";
const db = connect("", "memory://");
const auth = createAuth(db);
const app = createApp(db, auth);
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
test("checks database health and anonymous session access", async () => {
  expect(await (await app.request("/api/health")).json()).toEqual({
    ok: true,
    database: "pglite",
  });
  expect(await (await app.request("/api/session")).json()).toEqual({
    user: null,
    workspace: null,
    devSignIn: false,
    providers: [],
  });
  expect((await app.request("/api/skills")).status).toBe(401);
});
test("creates a workspace and saves isolated, numbered skill versions", async () => {
  const callum = await person("Callum Fraser", "callum@brackenmoor.example");
  const hannah = await person("Hannah Lindqvist", "hannah@brackenmoor.example");
  const workspace = { name: "Brackenmoor" };
  const result = await callum.request("workspaces", "POST", workspace);
  expect(result.status).toBe(201);
  const mine = api.workspace.parse(await result.json());
  expect(await (await callum.request("session")).json()).toEqual({
    workspace: mine,
    devSignIn: false,
    providers: [],
    user: {
      id: callum.userId,
      name: "Callum Fraser",
      email: "callum@brackenmoor.example",
    },
  });
  expect((await callum.request("workspaces", "POST", workspace)).status).toBe(
    409,
  );
  const input = {
    name: "draft",
    description: "Prepare notes",
    instructions: "Write notes.",
    files: [
      { path: "a", content: "same" },
      { path: "b", content: "same" },
    ],
  };
  expect(
    (await callum.request("skills", "POST", { ...input, name: "Draft" }))
      .status,
  ).toBe(400);
  const created = api.skillDetail.parse(
    await (await callum.request("skills", "POST", input)).json(),
  );
  expect(created).toMatchObject({
    instructions: input.instructions,
    version: 1,
    message: "Create skill",
    authorName: "Callum Fraser",
  });
  expect(await db.client.select().from(blob)).toHaveLength(2);
  expect((await callum.request("skills", "POST", input)).status).toBe(409);
  expect(await (await callum.request("skills/draft")).json()).toEqual(created);
  const update = {
    description: "New description",
    instructions: "New instructions",
    message: " ",
  };
  for (let i = 0; i < 2; i++) {
    const saved = api.skillDetail.parse(
      await (await callum.request("skills/draft", "PUT", update)).json(),
    );
    expect(saved).toMatchObject({
      description: update.description,
      version: 2,
      message: "Update SKILL.md",
    });
    expect(saved.files).toEqual(expect.arrayContaining(input.files));
  }
  expect(await db.client.select().from(skillVersion)).toHaveLength(2);
  expect(await (await callum.request("skills?created=me")).json()).toEqual([
    expect.objectContaining({ name: "draft", version: 2 }),
  ]);
  const other = api.workspace.parse(
    await (
      await hannah.request("workspaces", "POST", { name: "Second workspace" })
    ).json(),
  );
  expect((await hannah.request("skills/draft")).status).toBe(404);
  expect(await (await hannah.request("skills")).json()).toEqual([]);
  await expect(
    readSkill(
      db.client,
      { userId: callum.userId, workspaceId: other.id },
      "draft",
    ),
  ).rejects.toMatchObject({ status: 403 });
  const access = { userId: callum.userId, workspaceId: mine.id };
  for (const files of [
    [],
    [
      {
        path: "SKILL.md",
        content: "---\nname: other\ndescription: Example\n---\n",
      },
    ],
    [...created.files, { path: "../escape", content: "" }],
    [...created.files, { path: "large", content: "é".repeat(600000) }],
  ]) {
    await expect(
      saveSkill(db.client, access, "draft", {
        kind: "files",
        files,
        message: "Edit",
      }),
    ).rejects.toMatchObject({ status: 400 });
  }
});

test("enables development sign-in only on loopback outside production", () => {
  const local = {
    APP_URL: "http://localhost:5173",
    NIMBASE_AUTH_DISABLED: "true",
  };
  for (const host of ["localhost", "127.0.0.1", "[::1]"])
    for (const flag of ["true", "1"])
      expect(
        devAuthEnabled({
          ...local,
          APP_URL: "http://" + host,
          NIMBASE_AUTH_DISABLED: flag,
        }),
      ).toBe(true);
  for (const override of [
    { NODE_ENV: "production" },
    { APP_URL: "https://localhost.example" },
    { NIMBASE_AUTH_DISABLED: "TRUE" },
    { NIMBASE_AUTH_DISABLED: "" },
  ])
    expect(devAuthEnabled({ ...local, ...override })).toBe(false);
});
test("guards request origin and reuses the sample identity with a session cookie", async () => {
  const local = connect("", "memory://");
  try {
    await migrate(local);
    const origin = "http://localhost:5173";
    const app = createApp(
      local,
      createAuth(local, {
        ...env,
        APP_URL: origin,
        NODE_ENV: "test",
        NIMBASE_AUTH_DISABLED: "true",
        NIMBASE_AUTH_DISABLED_AS: "",
      }),
    );
    const sign = (headers: Record<string, string>) =>
      app.request(origin + "/api/auth/dev/sign-in", {
        method: "POST",
        headers,
      });
    for (const headers of [
      { host: "localhost:5173", origin: "http://localhost:4000" },
      { host: "outside.example", origin: "" },
      { host: "outside.example" },
    ])
      expect((await sign(headers as Record<string, string>)).status).toBe(403);
    const first = await sign({ origin });
    expect(first.status).toBe(200);
    const identity = await first.json();
    expect(identity.email).toBe("callum@brackenmoor.example");
    expect(await (await sign({ host: "localhost:5173" })).json()).toEqual(
      identity,
    );
    const session = await app.request("/api/session", {
      headers: { cookie: first.headers.get("set-cookie")!.split(";")[0] },
    });
    expect(await session.json()).toMatchObject({
      devSignIn: true,
      user: { ...identity, name: "Callum Fraser" },
    });
  } finally {
    if (local.kind === "pglite") await local.client.$client.close();
  }
});
