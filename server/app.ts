import { Hono, type Context } from "hono";
import { connectorRoutes } from "./mcp/routes.js";
import {
  agentConnection,
  oauthAccessToken,
  oauthRefreshToken,
  oauthConsent,
  user,
} from "./db/schema.js";
import { and, inArray, desc, eq, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Health } from "../shared/health.js";
import * as api from "../shared/skills.js";
import type { Database } from "./db/client.js";
import { workspace, membership } from "./db/schema.js";
import { configuredProviders, createAuth } from "./auth.js";
import {
  listSkills,
  readSkill,
  saveSkill,
  SkillError,
  type Access,
} from "./skills.js";
async function body<T>(c: Context, schema: z.ZodType<T>) {
  let value: unknown;
  try {
    value = await c.req.json();
  } catch {
    throw new SkillError(400, "Send a valid JSON body.");
  }
  return schema.parse(value);
}
export function createApp(database: Database, auth = createAuth(database)) {
  const db = database.client;
  const app = new Hono<{ Variables: { userId: string; access: Access } }>();
  async function currentWorkspace(userId: string) {
    const [row] = await db
      .select({ id: workspace.id, name: workspace.name, role: membership.role })
      .from(workspace)
      .innerJoin(membership, eq(workspace.id, membership.workspaceId))
      .where(eq(membership.userId, userId));
    return row ?? null;
  }
  app.onError((error, c) => {
    if (error instanceof SkillError)
      return c.json({ message: error.message }, error.status);
    if (error instanceof z.ZodError)
      return c.json({ message: error.issues[0].message }, 400);
    console.error(error);
    return c.json({ message: "Server error." }, 500);
  });
  app.get("/api/health", async (c) => {
    await db.execute(sql`select 1`);
    return c.json({ ok: true, database: database.kind } satisfies Health);
  });
  app.route("/", connectorRoutes(database, auth, currentWorkspace));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  app.get("/api/session", async (c) => {
    const login = await auth.api.getSession({ headers: c.req.raw.headers });
    return c.json(
      api.session.parse({
        user: login?.user ?? null,
        workspace: login ? await currentWorkspace(login.user.id) : null,
        devSignIn: auth.options.plugins.some(
          (plugin) => plugin.id === "nimbase-dev-sign-in",
        ),
        providers: configuredProviders,
      }),
    );
  });
  app.use("/api/*", async (c, next) => {
    const login = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!login) return c.json({ message: "Sign in first." }, 401);
    c.set("userId", login.user.id);
    await next();
  });
  app.get("/api/agents", async (c) => {
    const rows = await db
      .select({
        name: agentConnection.name,
        lastUsedAt: max(agentConnection.lastUsedAt),
      })
      .from(agentConnection)
      .where(eq(agentConnection.userId, c.get("userId")))
      .groupBy(agentConnection.name)
      .orderBy(desc(max(agentConnection.lastUsedAt)));
    return c.json(
      api.agents.parse(
        rows.map((r) => ({ ...r, lastUsedAt: r.lastUsedAt!.toISOString() })),
      ),
    );
  });
  app.delete("/api/agents/:name", async (c) => {
    const uid = c.get("userId");
    await db.transaction(async (tx) => {
      const clients = await tx
        .delete(agentConnection)
        .where(
          and(
            eq(agentConnection.userId, uid),
            eq(agentConnection.name, c.req.param("name")),
          ),
        )
        .returning();
      if (clients.length)
        for (const table of [oauthAccessToken, oauthRefreshToken, oauthConsent])
          await tx.delete(table).where(
            and(
              eq(table.userId, uid),
              inArray(
                table.clientId,
                clients.map((c) => c.clientId),
              ),
            ),
          );
    });
    return c.body(null, 204);
  });
  app.get("/api/people", async (c) => {
    const ws = await currentWorkspace(c.get("userId"));
    if (!ws) throw new SkillError(403, "Join a workspace first.");
    return c.json(
      await db
        .select({ name: user.name, email: user.email, role: membership.role })
        .from(membership)
        .innerJoin(user, eq(user.id, membership.userId))
        .where(eq(membership.workspaceId, ws.id))
        .orderBy(user.name, user.email),
    );
  });
  app.patch("/api/workspace", async (c) => {
    const ws = await currentWorkspace(c.get("userId"));
    if (ws?.role !== "admin")
      throw new SkillError(403, "Only an admin can rename the workspace.");
    const { name } = await body(c, api.createWorkspace);
    await db.update(workspace).set({ name }).where(eq(workspace.id, ws.id));
    return c.json({ ...ws, name });
  });
  app.post("/api/workspaces", async (c) => {
    const { name } = await body(c, api.createWorkspace);
    const result = await db.transaction(async (tx) => {
      const [row] = await tx.insert(workspace).values({ name }).returning();
      const [member] = await tx
        .insert(membership)
        .values({ workspaceId: row.id, userId: c.get("userId"), role: "admin" })
        .onConflictDoNothing()
        .returning();
      if (!member)
        throw new SkillError(409, "You already belong to a workspace.");
      return { id: row.id, name, role: member.role };
    });
    return c.json(result, 201);
  });
  app.use("/api/skills/*", async (c, next) => {
    const userId = c.get("userId");
    const row = await currentWorkspace(userId);
    if (!row) throw new SkillError(403, "Join a workspace first.");
    c.set("access", { workspaceId: row.id, userId });
    await next();
  });
  app.get("/api/skills", async (c) =>
    c.json(
      await listSkills(
        db,
        c.get("access"),
        api.listQuery.parse(c.req.query()).created === "me",
      ),
    ),
  );
  app.post("/api/skills", async (c) => {
    const input = await body(c, api.createSkill);
    return c.json(
      await saveSkill(db, c.get("access"), input.name, {
        kind: "create",
        input,
      }),
      201,
    );
  });
  app.get("/api/skills/:name", async (c) =>
    c.json(await readSkill(db, c.get("access"), c.req.param("name"))),
  );
  app.put("/api/skills/:name", async (c) =>
    c.json(
      await saveSkill(db, c.get("access"), c.req.param("name"), {
        kind: "update",
        input: await body(c, api.updateSkill),
      }),
    ),
  );
  return app;
}
