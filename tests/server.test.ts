import { betterAuth } from "better-auth";
import { randomBytes, createHash } from "node:crypto";
import { env } from "../server/env.js";
import { devAuthEnabled } from "../server/dev-sign-in.js";
import { beforeAll, afterAll, expect, test } from "vitest";
import { makeSignature } from "better-auth/crypto";
import { createApp } from "../server/app.js";
import { createAuth } from "../server/auth.js";
import { connect, migrate } from "../server/db/client.js";
import {
  membership,
  oauthConsent,
  agentConnection,
  oauthClient,
  agentFeedback,
  oauthAccessToken,
  oauthRefreshToken,
  blob,
  skillVersion,
} from "../server/db/schema.js";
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
  for (const [field, message] of [
    ["name", "Add a name."],
    ["description", "Add a description."],
  ])
    expect(
      await (
        await callum.request("skills", "POST", { ...input, [field]: "" })
      ).json(),
    ).toEqual({ message });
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
async function connection(send: typeof fetch, cookie: string) {
  const origin = "http://localhost:5173";
  const resource = origin + "/mcp";
  const get = async (path: string, init?: RequestInit) =>
    send(new URL(path, origin), { redirect: "manual", ...init });
  const json = async (response: Response) => {
    const value = await response.json();
    if (!response.ok) throw new Error(JSON.stringify(value));
    return value;
  };
  const metadata = await json(
    await get("/.well-known/oauth-protected-resource/mcp"),
  );
  expect(metadata.resource).toBe(resource);
  const discovery = await json(
    await get("/.well-known/oauth-authorization-server/api/auth"),
  );
  const callback = "http://127.0.0.1:9843/callback";
  const client = await json(
    await get(discovery.registration_endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Claude Code",
        redirect_uris: [callback],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      }),
    }),
  );
  const verifier = randomBytes(48).toString("base64url");
  const authUrl = new URL(discovery.authorization_endpoint);
  authUrl.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: callback,
    response_type: "code",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    scope: "offline_access",
    resource,
    state: "test",
  }).toString();
  const start = await get(authUrl.href, {
    headers: { cookie, accept: "text/html" },
  });
  const consent = new URL(start.headers.get("location") ?? "", origin);
  expect(consent.pathname).toBe("/consent");
  const decision = await json(
    await get("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({
        oauth_query: consent.search.slice(1),
        accept: true,
      }),
    }),
  );
  const code = new URL(decision.url).searchParams.get("code");
  if (!code) throw new Error("Missing authorization code");
  const exchange = async (params: Record<string, string>) =>
    json(
      await get(discovery.token_endpoint, {
        method: "POST",
        body: new URLSearchParams({
          client_id: client.client_id,
          resource,
          ...params,
        }),
      }),
    );
  const tokens = await exchange({
    grant_type: "authorization_code",
    redirect_uri: callback,
    code,
    code_verifier: verifier,
  });
  const renewed = await exchange({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  });
  expect(
    new URL(
      (
        await get(authUrl.href, { headers: { cookie, accept: "text/html" } })
      ).headers.get("location") ?? "",
      origin,
    ).pathname,
  ).toBe("/consent");
  for (const [table, raw] of [
    [oauthAccessToken, renewed.access_token],
    [oauthRefreshToken, renewed.refresh_token],
  ] as const) {
    const stored = await db.client.select({ token: table.token }).from(table);
    expect(stored.map((row) => row.token)).toContain(
      createHash("sha256").update(raw).digest("hex"),
    );
    expect(stored.map((row) => row.token)).not.toContain(raw);
  }
  return {
    token: String(renewed.access_token),
    revoke: () =>
      get(discovery.revocation_endpoint, {
        method: "POST",
        body: new URLSearchParams({
          client_id: client.client_id,
          token: renewed.access_token,
          token_type_hint: "access_token",
        }),
      }),
  };
}

test("registers, authorizes and refreshes a workspace-scoped connector", async () => {
  const challenge = await app.request("/mcp", { method: "POST" });
  expect(challenge.status).toBe(401);
  expect(challenge.headers.get("www-authenticate")).toContain(
    "/.well-known/oauth-protected-resource/mcp",
  );
  for (const path of [
    "oauth-protected-resource",
    "oauth-authorization-server",
    "openid-configuration",
    "openid-configuration/api/auth",
  ])
    expect((await app.request("/.well-known/" + path)).status).toBe(200);
  const owner = await person("Callum Fraser", "connector@brackenmoor.example");
  const other = await person("Hannah Lindqvist", "other@brackenmoor.example");
  const send: typeof fetch = async (input, init) =>
    app.fetch(new Request(input, init));
  const { token } = await connection(send, owner.cookie);
  async function rpc(method: string, params: unknown, bearer = token) {
    const r = await app.request("/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer " + bearer,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    expect(r.status).toBe(200);
    return (await r.json()).result;
  }
  const call = (name: string, args = {}) =>
    rpc("tools/call", { name, arguments: args });
  expect(
    (await rpc("tools/list", {})).tools
      .map((t: { name: string }) => t.name)
      .sort(),
  ).toEqual([
    "find_skills",
    "get_guide",
    "report_issue",
    "save_skill",
    "use_skill",
  ]);
  expect((await call("get_guide")).isError).toBe(true);
  await owner.request("workspaces", "POST", { name: "Brackenmoor" });
  await other.request("workspaces", "POST", { name: "Brackenmoor" });
  await other.request("skills", "POST", {
    name: "private",
    description: "Private",
    instructions: "Private",
  });
  expect((await call("use_skill", { name: "private" })).isError).toBe(true);
  expect((await call("get_guide")).content[0].text).toContain("# Nimbase");
  expect((await call("find_skills")).content[0].text).toBe("No skills found.");
  const input = {
    name: "draft",
    description: "Prepare notes",
    instructions: "Write notes.",
    message: "Create draft",
    files: [
      { path: "a", content: "A" },
      { path: "b", content: "B" },
    ],
  };
  expect((await call("save_skill", input)).content[0].text).toContain("v1");
  expect(
    (await call("save_skill", { ...input, files: [], delete_files: ["a"] }))
      .content[0].text,
  ).toContain("v2");
  expect((await call("save_skill", { ...input, message: "" })).isError).toBe(
    true,
  );
  expect(
    (await call("find_skills", { query: "NOTES Draf" })).content[0].text,
  ).toContain("v2");
  expect((await call("use_skill", { name: "draft" })).content[0].text).toBe(
    "Write notes.\n\nOther files, read with use_skill and file:\n- b",
  );
  expect(
    (await call("use_skill", { name: "draft", file: "b" })).content[0].text,
  ).toBe("B");
  expect((await call("use_skill", { name: "draft", file: "a" })).isError).toBe(
    true,
  );
  expect(
    (await call("report_issue", { what_happened: "Missing example" }))
      .content[0].text,
  ).toContain("Thanks");
  expect((await call("report_issue", { what_happened: "" })).isError).toBe(
    true,
  );
  expect(await (await owner.request("skills")).json()).toMatchObject([
    { authorAgent: "Claude Code", authorName: "Callum Fraser" },
  ]);
  expect(await (await owner.request("agents")).json()).toMatchObject([
    { name: "Claude Code" },
  ]);
  expect(await db.client.select().from(agentFeedback)).toMatchObject([
    {
      userId: owner.userId,
      agentName: "Claude Code",
      whatHappened: "Missing example",
    },
  ]);
  expect(await (await other.request("agents")).json()).toEqual([]);
  const initialize = () =>
    rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "Cursor", version: "1" },
    });
  expect((await initialize()).instructions).toContain(
    "Skills in this workspace:\n- draft: Prepare notes",
  );
  for (let i = 0; i < 12; i++)
    await owner.request("skills", "POST", {
      name: "notes-" + i,
      description: "a".repeat(150),
      instructions: "",
    });
  const { instructions } = await initialize();
  expect(instructions).toMatch(
    /And \d+ more\. Call find_skills to see them\.$/,
  );
  expect(instructions).not.toContain("a".repeat(121));
  expect(await rpc("tools/list", {})).not.toHaveProperty("instructions");
  const second = await connection(send, other.cookie);
  await rpc("tools/list", {}, second.token);
  expect((await owner.request("agents/Claude%20Code", "DELETE")).status).toBe(
    204,
  );
  await rpc("tools/list", {}, second.token);
  expect((await second.revoke()).status).toBe(200);
  expect(await (await owner.request("agents")).json()).toEqual([]);
  for (const table of [oauthAccessToken, oauthRefreshToken, oauthConsent])
    expect(
      (await db.client.select({ userId: table.userId }).from(table)).map(
        (row) => row.userId,
      ),
    ).not.toContain(owner.userId);

  expect(
    (
      await app.request("/mcp", {
        method: "POST",
        headers: { authorization: "Bearer " + token },
      })
    ).status,
  ).toBe(401);
});

test("lists each agent once by most recent use", async () => {
  const owner = await person("Callum Fraser", "sidebar@brackenmoor.example");
  const names = ["Claude Code", "ChatGPT", "Claude Code"];
  for (const [index, name] of names.entries()) {
    const clientId = "sidebar-" + index;
    await db.client
      .insert(oauthClient)
      .values({ id: clientId, clientId, redirectUris: [] });
    await db.client.insert(agentConnection).values({
      userId: owner.userId,
      clientId,
      name,
      lastUsedAt: new Date(Date.UTC(2026, 0, index + 1)),
    });
  }
  expect(await (await owner.request("agents")).json()).toEqual([
    { name: "Claude Code", lastUsedAt: "2026-01-03T00:00:00.000Z" },
    { name: "ChatGPT", lastUsedAt: "2026-01-02T00:00:00.000Z" },
  ]);
});

test("lists workspace members and restricts renaming to admins", async () => {
  const admin = await person("Callum Fraser", "admin@brackenmoor.example");
  const member = await person("Hannah Lindqvist", "member@brackenmoor.example");
  const ws = api.workspace.parse(
    await (
      await admin.request("workspaces", "POST", { name: "Brackenmoor" })
    ).json(),
  );
  await db.client
    .insert(membership)
    .values({ workspaceId: ws.id, userId: member.userId, role: "member" });
  expect(await (await member.request("people")).json()).toEqual([
    {
      name: "Callum Fraser",
      email: "admin@brackenmoor.example",
      role: "admin",
    },
    {
      name: "Hannah Lindqvist",
      email: "member@brackenmoor.example",
      role: "member",
    },
  ]);
  expect(
    (await member.request("workspace", "PATCH", { name: "Brackenmoor East" }))
      .status,
  ).toBe(403);
  expect(
    await (
      await admin.request("workspace", "PATCH", { name: "Brackenmoor East" })
    ).json(),
  ).toEqual({ ...ws, name: "Brackenmoor East" });
  expect(await (await member.request("session")).json()).toMatchObject({
    workspace: { name: "Brackenmoor East" },
  });
});

test("links GitHub and Google sign-ins with the same verified email", async () => {
  const profile = {
    name: "Callum Fraser",
    email: "linked@brackenmoor.example",
    emailVerified: true,
  };
  const provider = {
    clientId: "test",
    verifyIdToken: async (token: string) => token === "verified",
  };
  const linked = betterAuth({
    ...auth.options,
    socialProviders: { github: provider, google: provider },
  });
  for (const provider of (await linked.$context).socialProviders)
    provider.getUserInfo = async () => ({
      user: profile,
      data: { id: 123, sub: "subject" },
    });
  async function signIn(id: "github" | "google") {
    const response = await linked.api.signInSocial({
      body: { provider: id, idToken: { token: "verified" } },
      asResponse: true,
    });
    expect(response.status).toBe(200);
    return (await response.json()).user.id;
  }
  const first = await signIn("github");
  expect(first).toBeTruthy();
  profile.emailVerified = false;
  const unverified = await linked.api.signInSocial({
    body: { provider: "google", idToken: { token: "verified" } },
    asResponse: true,
  });
  expect(unverified.status).toBe(401);
  profile.emailVerified = true;
  expect(await signIn("google")).toBe(first);
});
