import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { connectorRoutes } from "./mcp/routes.js";
import {
  agentConnection,
  oauthAccessToken,
  oauthRefreshToken,
  oauthConsent,
  user,
  team,
  teamMember,
  skillGrant,
  skill,
} from "./db/schema.js";
import { and, inArray, desc, eq, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Health } from "../shared/health.js";
import * as api from "../shared/skills.js";
import type { Database } from "./db/client.js";
import { workspace, membership } from "./db/schema.js";
import { configuredProviders, createAuth } from "./auth.js";
import {
  skillPermission,
  requireEdit,
  lockWorkspace,
  type Db,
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
  app.get("/api/invites/:token", async (c) => {
    const [row] = await db
      .select({ workspace: workspace.name })
      .from(workspace)
      .where(eq(workspace.inviteToken, c.req.param("token")));
    if (!row) throw new SkillError(404, "Invite not found.");
    return c.json(row);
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
  async function disconnect(tx: Db, uid: string, name?: string) {
    const clients = await tx
      .delete(agentConnection)
      .where(
        and(
          eq(agentConnection.userId, uid),
          name === undefined ? undefined : eq(agentConnection.name, name),
        ),
      )
      .returning();
    for (const table of [oauthAccessToken, oauthRefreshToken, oauthConsent])
      await tx.delete(table).where(
        and(
          eq(table.userId, uid),
          name === undefined
            ? undefined
            : inArray(
                table.clientId,
                clients.map((c) => c.clientId),
              ),
        ),
      );
  }
  app.delete("/api/agents/:name", async (c) => {
    await db.transaction((tx) =>
      disconnect(tx, c.get("userId"), c.req.param("name")),
    );
    return c.body(null, 204);
  });
  async function memberContext(tx: Db, uid: string, admin = false) {
    const [initial] = await tx
      .select()
      .from(membership)
      .where(eq(membership.userId, uid));
    if (!initial) throw new SkillError(403, "Join a workspace first.");
    await lockWorkspace(tx, initial.workspaceId);
    const [row] = await tx
      .select()
      .from(membership)
      .where(
        and(
          eq(membership.userId, uid),
          eq(membership.workspaceId, initial.workspaceId),
        ),
      );
    if (!row || (admin && row.role !== "admin"))
      throw new SkillError(403, "Admin access required.");
    return row;
  }
  async function directory(tx: Db, id: string) {
    const people = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: membership.role,
      })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .where(eq(membership.workspaceId, id))
      .orderBy(user.name, user.email);
    const groups = await tx
      .select()
      .from(team)
      .where(eq(team.workspaceId, id))
      .orderBy(team.name);
    const links = await tx
      .select({ teamId: teamMember.teamId, userId: teamMember.userId })
      .from(teamMember)
      .innerJoin(team, eq(team.id, teamMember.teamId))
      .where(eq(team.workspaceId, id));
    return {
      people: people.map((p) => ({
        ...p,
        teams: groups
          .filter((t) =>
            links.some((l) => l.teamId === t.id && l.userId === p.id),
          )
          .map((t) => t.name),
      })),
      teams: groups.map((t) => ({
        id: t.id,
        name: t.name,
        members: people
          .filter((p) =>
            links.some((l) => l.userId === p.id && l.teamId === t.id),
          )
          .map(({ id, name }) => ({ id, name })),
      })),
    };
  }
  for (const key of ["teams", "people"] as const)
    app.get("/api/" + key, async (c) =>
      c.json(
        await db.transaction(async (tx) => {
          const { workspaceId } = await memberContext(tx, c.get("userId"));
          return (await directory(tx, workspaceId))[key];
        }),
      ),
    );
  app.on(["PATCH", "DELETE"], "/api/people/:userId", async (c) => {
    const uid = c.req.param("userId"),
      remove = c.req.method === "DELETE";
    await db.transaction(async (tx) => {
      const { workspaceId } = await memberContext(
        tx,
        c.get("userId"),
        !(remove && uid === c.get("userId")),
      );
      const members = await tx
        .select()
        .from(membership)
        .where(eq(membership.workspaceId, workspaceId));
      const target = members.find((m) => m.userId === uid);
      if (!target) throw new SkillError(404, "Member not found.");
      const role = remove
        ? null
        : (await body(c, api.workspace.pick({ role: true }))).role;
      if (
        target.role === "admin" &&
        role !== "admin" &&
        members.filter((m) => m.role === "admin").length === 1
      )
        throw new SkillError(409, "The workspace needs an admin.");
      if (role)
        await tx
          .update(membership)
          .set({ role })
          .where(eq(membership.userId, uid));
      else {
        await disconnect(tx, uid);
        await tx
          .delete(skillGrant)
          .where(
            and(
              eq(skillGrant.kind, "user"),
              eq(skillGrant.subjectId, uid),
              inArray(
                skillGrant.skillId,
                tx
                  .select({ id: skill.id })
                  .from(skill)
                  .where(eq(skill.workspaceId, workspaceId)),
              ),
            ),
          );
        await tx.delete(membership).where(eq(membership.userId, uid));
      }
    });
    return c.body(null, 204);
  });
  app.on(["GET", "POST", "DELETE"], "/api/invite", async (c) =>
    c.json(
      await db.transaction(async (tx) => {
        const { workspaceId } = await memberContext(tx, c.get("userId"), true);
        const where = eq(workspace.id, workspaceId);
        if (c.req.method === "GET")
          return (
            await tx
              .select({ token: workspace.inviteToken })
              .from(workspace)
              .where(where)
          )[0];
        const token =
          c.req.method === "POST"
            ? randomBytes(32).toString("base64url")
            : null;
        await tx.update(workspace).set({ inviteToken: token }).where(where);
        return { token };
      }),
    ),
  );
  app.post("/api/invites/:token/accept", async (c) =>
    c.json(
      await db.transaction(async (tx) => {
        const uid = c.get("userId"),
          token = c.req.param("token");
        await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, uid))
          .for("update");
        const [prior] = await tx
          .select()
          .from(membership)
          .where(eq(membership.userId, uid));
        const [invite] = await tx
          .select()
          .from(workspace)
          .where(eq(workspace.inviteToken, token));
        if (!invite) throw new SkillError(404, "Invite not found.");
        for (const id of [
          ...new Set([invite.id, prior?.workspaceId ?? invite.id]),
        ].sort())
          await lockWorkspace(tx, id);
        const [dest] = await tx
          .select()
          .from(workspace)
          .where(eq(workspace.inviteToken, token));
        if (!dest) throw new SkillError(404, "Invite not found.");
        const [member] = await tx
          .select()
          .from(membership)
          .where(eq(membership.userId, uid));
        if (member?.workspaceId === dest.id)
          return { id: dest.id, name: dest.name, role: member.role };
        if (member) {
          const [old] = await tx
            .select()
            .from(workspace)
            .where(eq(workspace.id, member.workspaceId));
          const members = await tx
            .select()
            .from(membership)
            .where(eq(membership.workspaceId, old.id))
            .limit(2);
          const skills = await tx
            .select({ id: skill.id })
            .from(skill)
            .where(eq(skill.workspaceId, old.id))
            .limit(1);
          if (members.length > 1 || skills.length)
            throw new SkillError(
              409,
              "You already belong to " + old.name + ".",
            );
          await disconnect(tx, uid);
          await tx.delete(workspace).where(eq(workspace.id, old.id));
        }
        await tx
          .insert(membership)
          .values({ workspaceId: dest.id, userId: uid, role: "member" });
        return { id: dest.id, name: dest.name, role: "member" };
      }),
    ),
  );
  app.post("/api/teams", async (c) =>
    c.json(
      await db.transaction(async (tx) => {
        const { workspaceId } = await memberContext(tx, c.get("userId"), true);
        const { name } = await body(c, api.createWorkspace);
        const [row] = await tx
          .insert(team)
          .values({ workspaceId, name })
          .onConflictDoNothing()
          .returning();
        if (!row) throw new SkillError(409, "Choose another team name.");
        return { id: row.id, name, members: [] };
      }),
      201,
    ),
  );
  app.on(["PATCH", "DELETE"], "/api/teams/:id", async (c) => {
    const result = await db.transaction(async (tx) => {
      const { workspaceId } = await memberContext(tx, c.get("userId"), true),
        id = c.req.param("id");
      const { teams, people } = await directory(tx, workspaceId);
      if (!teams.some((t) => t.id === id))
        throw new SkillError(404, "Team not found.");
      if (c.req.method === "DELETE") {
        await tx
          .delete(skillGrant)
          .where(
            and(eq(skillGrant.kind, "team"), eq(skillGrant.subjectId, id)),
          );
        await tx.delete(team).where(eq(team.id, id));
        return null;
      }
      const { name, memberIds } = await body(c, api.changeTeam);
      if (name) {
        if (teams.some((t) => t.id !== id && t.name === name))
          throw new SkillError(409, "Choose another team name.");
        await tx.update(team).set({ name }).where(eq(team.id, id));
      }
      if (memberIds) {
        if (memberIds.some((uid) => !people.some((p) => p.id === uid)))
          throw new SkillError(400, "Choose workspace members.");
        await tx.delete(teamMember).where(eq(teamMember.teamId, id));
        if (memberIds.length)
          await tx
            .insert(teamMember)
            .values(
              [...new Set(memberIds)].map((userId) => ({ teamId: id, userId })),
            );
      }
      return (await directory(tx, workspaceId)).teams.find((t) => t.id === id)!;
    });
    return result ? c.json(result) : c.body(null, 204);
  });
  app.patch("/api/workspace", async (c) => {
    const { name } = await body(c, api.createWorkspace);
    return c.json(
      await db.transaction(async (tx) => {
        const { workspaceId: id, role } = await memberContext(
          tx,
          c.get("userId"),
          true,
        );
        await tx.update(workspace).set({ name }).where(eq(workspace.id, id));
        return { id, name, role };
      }),
    );
  });
  app.post("/api/workspaces", async (c) => {
    const { name } = await body(c, api.createWorkspace);
    const result = await db.transaction(async (tx) => {
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, c.get("userId")))
        .for("update");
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
        c.req.query("shared") === "me",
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
  app.on(["GET", "PUT"], "/api/skills/:name/access", async (c) =>
    c.json(
      await db.transaction(async (tx) => {
        const a = c.get("access");
        await lockWorkspace(tx, a.workspaceId);
        const { id, level, canDelete, canChangeAccess } = await skillPermission(
          tx,
          a,
          c.req.param("name"),
        );
        const { people, teams } = await directory(tx, a.workspaceId);
        const [ws] = await tx
          .select()
          .from(workspace)
          .where(eq(workspace.id, a.workspaceId));
        const subjects = [
          {
            kind: "workspace",
            id: ws.id,
            name: ws.name,
            detail: "Workspace · " + people.length + " people",
          },
          ...teams.map((t) => ({
            kind: "team",
            id: t.id,
            name: t.name,
            detail: "Team · " + t.members.length + " people",
          })),
          ...people.map((p) => ({
            kind: "user",
            id: p.id,
            name: p.name,
            detail: p.email,
          })),
        ];
        if (c.req.method === "PUT") {
          requireEdit(level);
          const { grants } = await body(c, api.replaceGrants);
          const rows = grants.map((g) => {
            const subjectId = g.id ?? (g.kind === "workspace" ? ws.id : "");
            if (!subjects.some((s) => s.kind === g.kind && s.id === subjectId))
              throw new SkillError(400, "Choose a subject in this workspace.");
            return { skillId: id, kind: g.kind, subjectId, level: g.level };
          });
          if (
            new Set(rows.map((g) => g.kind + ":" + g.subjectId)).size !==
            rows.length
          )
            throw new SkillError(400, "Choose each subject once.");
          await tx.delete(skillGrant).where(eq(skillGrant.skillId, id));
          if (rows.length) await tx.insert(skillGrant).values(rows);
        }
        const grants = (
          await tx.select().from(skillGrant).where(eq(skillGrant.skillId, id))
        ).map((g) => ({
          ...subjects.find((s) => s.kind === g.kind && s.id === g.subjectId)!,
          level: g.level,
        }));
        const permission =
          c.req.method === "PUT"
            ? await skillPermission(tx, a, c.req.param("name")).catch(
                (e: unknown) => {
                  if (e instanceof SkillError && e.status === 404) return null;
                  throw e;
                },
              )
            : { level, canChangeAccess, canDelete };
        return permission
          ? api.skillAccess.parse({ ...permission, grants })
          : null;
      }),
    ),
  );
  app.delete("/api/skills/:name", async (c) => {
    const a = c.get("access");
    await db.transaction(async (tx) => {
      await lockWorkspace(tx, a.workspaceId);
      const p = await skillPermission(tx, a, c.req.param("name"));
      if (!p.canDelete)
        throw new SkillError(
          403,
          "Only the creator or an admin can delete this skill.",
        );
      await tx.delete(skill).where(eq(skill.id, p.id));
    });
    return c.body(null, 204);
  });
  return app;
}
