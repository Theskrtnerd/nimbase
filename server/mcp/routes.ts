import type { Sender } from "../email.js";
import { Hono } from "hono";
import { eq, sql } from "drizzle-orm";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { z } from "zod";
import type { createAuth } from "../auth.js";
import type { Database } from "../db/client.js";
import { agentConnection, oauthClient } from "../db/schema.js";
import { SkillError } from "../skills.js";
import { handleMcp } from "./server.js";
export function agentName(name: string | null) {
  let value = (name ?? "").slice(0, 100).trim();
  const start = value.lastIndexOf("(");
  if (
    start >= 0 &&
    value.endsWith(")") &&
    value.indexOf(")", start) === value.length - 1
  )
    value = value.slice(0, start).trimEnd();
  return value || "Unknown client";
}
export async function connector(
  database: Database,
  auth: ReturnType<typeof createAuth>,
  headers: Headers,
) {
  const db = database.client;
  const identity = await auth.api.connectorIdentity({
    headers,
  });
  const [client] = identity
    ? await db
        .select()
        .from(oauthClient)
        .where(eq(oauthClient.clientId, identity.clientId))
    : [];
  if (!identity || !client || client.disabled) return null;
  const name = agentName(client.name);
  await db
    .insert(agentConnection)
    .values({ ...identity, name })
    .onConflictDoUpdate({
      target: [agentConnection.userId, agentConnection.clientId],
      set: { name, lastUsedAt: sql`now()` },
    });
  return { ...identity, name };
}
export function connectorRoutes(
  database: Database,
  auth: ReturnType<typeof createAuth>,
  currentWorkspace: (
    userId: string,
  ) => Promise<{ id: string; role: string } | null>,
  sender: Sender | null,
  fetcher: typeof fetch = fetch,
) {
  const app = new Hono<{
    Variables: { connector: Awaited<ReturnType<typeof connector>> };
  }>();
  const db = database.client;
  async function pending(query: string, headers: Headers) {
    if (!(await verifyOAuthQueryParams(query, auth.options.secret)))
      return false;
    const session = await auth.api.getSession({ headers });
    return (
      !!session &&
      new URLSearchParams(query).get("ba_pl") === session.session.id
    );
  }
  const origin = new URL(auth.options.baseURL).origin;
  for (const doc of [
    "oauth-authorization-server",
    "openid-configuration",
    "oauth-protected-resource",
  ]) {
    const resource = doc === "oauth-protected-resource";
    for (const suffix of ["", resource ? "/mcp" : "/api/auth"]) {
      app.get("/.well-known/" + doc + suffix, (c) =>
        auth.handler(
          new Request(
            origin +
              (resource
                ? "/.well-known/" + doc + "/mcp"
                : "/api/auth/.well-known/" + doc),
            { headers: c.req.raw.headers },
          ),
        ),
      );
    }
  }
  app.on(
    ["GET", "POST"],
    ["/api/auth/oauth2/authorize", "/api/auth/oauth2/authorize/"],
    async (c) => {
      const request = c.req.raw;
      const url = new URL(request.url);
      url.pathname = "/api/auth/oauth2/authorize";
      const post = request.method === "POST";
      if (
        post &&
        !request.headers
          .get("content-type")
          ?.startsWith("application/x-www-form-urlencoded")
      )
        return c.body(null, 415);
      const params = post
        ? new URLSearchParams(await request.text())
        : url.searchParams;
      const prompts = new Set(
        (params.get("prompt") ?? "").split(/\s+/).filter(Boolean),
      );
      prompts.delete("none");
      prompts.add("consent");
      params.set("prompt", [...prompts].join(" "));
      return auth.handler(
        new Request(url, {
          method: request.method,
          headers: request.headers,
          body: post ? params : undefined,
        }),
      );
    },
  );
  app.all("/mcp", async (c) => {
    if (c.req.header("origin") && c.req.header("origin") !== origin)
      return c.body(null, 403);
    const identity = c.get("connector");
    if (!identity) {
      const challenge = [
        'Bearer resource_metadata="' +
          origin +
          '/.well-known/oauth-protected-resource/mcp"',
        'scope="offline_access"',
        ...(/^Bearer /i.test(c.req.header("authorization") ?? "")
          ? [
              'error="invalid_token"',
              'error_description="The access token is expired or not valid"',
            ]
          : []),
      ].join(", ");
      c.header("WWW-Authenticate", challenge);
      return c.json(
        {
          jsonrpc: "2.0",
          error: { code: -32001, message: "Sign in to Nimbase." },
          id: null,
          _meta: { "mcp/www_authenticate": [challenge] },
        },
        401,
      );
    }
    const ws = await currentWorkspace(identity.userId);
    return handleMcp(
      c.req.raw,
      db,
      ws
        ? { userId: identity.userId, workspaceId: ws.id, role: ws.role }
        : null,
      identity.name,
      origin,
      auth.options.secret,
      sender,
      fetcher,
    );
  });
  app.get("/api/consent", async (c) => {
    const query = new URL(c.req.url).searchParams.toString();
    if (!(await pending(query, c.req.raw.headers)))
      throw new SkillError(400, "Invalid authorization request.");
    const params = new URLSearchParams(query);
    const [client] = await db
      .select()
      .from(oauthClient)
      .where(eq(oauthClient.clientId, params.get("client_id") ?? ""));
    const uri = params.get("redirect_uri");
    if (!uri || !client || client.disabled)
      throw new SkillError(400, "Invalid authorization request.");
    c.header("Cache-Control", "no-store");
    return c.json({
      name: agentName(client.name),
      host: new URL(uri).host,
    });
  });
  app.post("/api/auth/oauth2/consent", async (c) => {
    if (c.req.header("origin") !== origin) return c.body(null, 403);
    const body = z.object({ oauth_query: z.string() }).safeParse(
      await c.req.raw
        .clone()
        .json()
        .catch(() => null),
    );
    if (
      !body.success ||
      !(await pending(body.data.oauth_query, c.req.raw.headers))
    )
      throw new SkillError(400, "Invalid authorization request.");
    return auth.handler(c.req.raw);
  });
  return app;
}
