import { upload } from "./uploads.js";
import { env } from "./env.js";
import { inviteMessage, sendEmail, type Sender } from "./email.js";
import { randomBytes } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { bodyLimit } from "hono/body-limit";
import { Hono, type Context } from "hono";
import { connector, connectorRoutes } from "./mcp/routes.js";
import {
  agentConnection,
  oauthAccessToken,
  oauthRefreshToken,
  oauthConsent,
  user,
  team,
  teamMember,
  stack,
  stackSkill,
  stackGrant,
  skillGrant,
  skill,
} from "./db/schema.js";
import { gt, and, inArray, desc, eq, max, count, sql } from "drizzle-orm";
import { z } from "zod";
import type { Health } from "../shared/health.js";
import * as api from "../shared/skills.js";
import type { Database } from "./db/client.js";
import { workspace, membership, invite } from "./db/schema.js";
import { configuredProviders, createAuth } from "./auth.js";
import {
  access,
  history,
  historyVersion,
  publicSkill,
  skillPermission,
  requireEdit,
  lockWorkspace,
  type Db,
  listSkills,
  skillSummaries,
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
export function createApp(
  database: Database,
  authentication?: ReturnType<typeof createAuth>,
  sender: Sender | null = sendEmail,
) {
  const auth = authentication ?? createAuth(database, undefined, sender);
  const db: Db = database.client;
  const app = new Hono<{
    Variables: {
      userId: string;
      access: Access;
      connector: Awaited<ReturnType<typeof connector>>;
    };
  }>();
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
  const limitBody = (maxSize: number) =>
    bodyLimit({
      maxSize,
      onError: (c) => c.json({ message: "Request body too large." }, 413),
    });
  const smallBody = limitBody(64 * 1024);
  const largeBody = limitBody(4 * 1024 * 1024);
  app.use("/api/*", (c, next) => {
    if (c.req.path.startsWith("/api/uploads/")) return next();
    return (/^\/api\/auth(?:\/|$)/.test(c.req.path) ? smallBody : largeBody)(
      c,
      next,
    );
  });
  app.use("/mcp/*", async (c, next) => {
    const identity =
      c.req.path === "/mcp"
        ? await connector(database, auth, c.req.raw.headers)
        : null;
    c.set("connector", identity);
    return (identity ? largeBody : smallBody)(c, next);
  });
  app.use("/api/*", async (c, next) => {
    if (!/^Bearer /i.test(c.req.header("authorization") ?? "")) return next();
    const allowed =
      (c.req.method === "GET" &&
        (c.req.path === "/api/session" ||
          /^\/api\/skills(?:\/[^/]+)?$/.test(c.req.path))) ||
      (c.req.method === "PUT" &&
        /^\/api\/skills\/[^/]+\/files$/.test(c.req.path));
    const identity =
      allowed && (await connector(database, auth, c.req.raw.headers));
    if (identity) c.set("userId", identity.userId);
    return next();
  });
  app.post("/api/uploads/:token", (c) =>
    upload(
      db,
      auth.options.secret,
      new URL(auth.options.baseURL).origin,
      c.req.param("token"),
      c.req.raw,
    ),
  );
  app.get("/api/health", async (c) => {
    await db.execute(sql`select 1`);
    return c.json({ ok: true, database: database.kind } satisfies Health);
  });
  app.route("/", connectorRoutes(database, auth, currentWorkspace));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  app.get("/api/session", async (c) => {
    const login = await auth.api.getSession({ headers: c.req.raw.headers });
    let account = login?.user;
    if (!account && c.get("userId")) {
      const [row] = await db
        .select()
        .from(user)
        .where(eq(user.id, c.get("userId")));
      account = row;
    }
    return c.json(
      api.session.parse({
        legal:
          env.TERMS_URL && env.PRIVACY_URL
            ? { terms: env.TERMS_URL, privacy: env.PRIVACY_URL }
            : null,
        user: account ?? null,
        workspace: account ? await currentWorkspace(account.id) : null,
        devSignIn: auth.options.plugins.some(
          (plugin) => plugin.id === "nimbase-dev-sign-in",
        ),
        emailLink: auth.emailLink,
        providers: configuredProviders,
      }),
    );
  });
  app.get("/api/invites/:token", async (c) => {
    const [row] = await db
      .select({ workspace: workspace.name })
      .from(workspace)
      .innerJoin(invite, eq(invite.workspaceId, workspace.id))
      .where(
        and(
          eq(invite.token, c.req.param("token")),
          gt(invite.expiresAt, new Date()),
        ),
      );
    if (!row) throw new SkillError(404, "Invite not found.");
    return c.json(row);
  });
  function download(value: {
    name: string;
    files: { path: string; content: string }[];
  }) {
    const archive = zipSync(
      Object.fromEntries(
        value.files.map((f) => [value.name + "/" + f.path, strToU8(f.content)]),
      ),
      { level: 0 },
    );
    return new Response(new Uint8Array(archive), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="' + value.name + '.zip"',
      },
    });
  }
  app.get("/api/public/skills/:token", async (c) =>
    c.json(await publicSkill(db, c.req.param("token"))),
  );
  app.get("/api/public/skills/:token/download", async (c) =>
    download(await publicSkill(db, c.req.param("token"))),
  );
  app.use("/api/*", async (c, next) => {
    const login = await auth.api.getSession({ headers: c.req.raw.headers });
    const origin = c.req.header("origin");
    if (
      c.req.method !== "GET" &&
      c.req.method !== "HEAD" &&
      !c.get("userId") &&
      origin !== undefined &&
      origin !== new URL(auth.options.baseURL).origin
    )
      throw new SkillError(403, "Invalid origin.");
    const uid = c.get("userId") ?? login?.user.id;
    if (!uid) return c.json({ message: "Sign in first." }, 401);
    c.set("userId", uid);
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
        await tx
          .delete(stackGrant)
          .where(
            and(
              eq(stackGrant.kind, "user"),
              eq(stackGrant.subjectId, uid),
              inArray(
                stackGrant.stackId,
                tx
                  .select({ id: stack.id })
                  .from(stack)
                  .where(eq(stack.workspaceId, workspaceId)),
              ),
            ),
          );
        await tx.delete(membership).where(eq(membership.userId, uid));
      }
    });
    return c.body(null, 204);
  });
  async function inviteList(tx: Db, workspaceId: string) {
    const rows = await tx
      .select({
        id: invite.id,
        email: invite.email,
        token: invite.token,
        expiresAt: invite.expiresAt,
      })
      .from(invite)
      .where(eq(invite.workspaceId, workspaceId))
      .orderBy(invite.createdAt, invite.email);
    return api.invites.parse({
      email: !!sender,
      invites: rows.map((row) => ({
        ...row,
        expiresAt: row.expiresAt.toISOString(),
      })),
    });
  }
  app.get("/api/invites", async (c) =>
    c.json(
      await db.transaction(async (tx) => {
        const { workspaceId } = await memberContext(tx, c.get("userId"), true);
        return inviteList(tx, workspaceId);
      }),
    ),
  );
  async function deliver(c: Context, uid: string, id?: string) {
    const { list, messages } = await db.transaction(async (tx) => {
      const { workspaceId } = await memberContext(tx, uid, true);
      const expiresAt = new Date(Date.now() + 7 * 86400000);
      let recipients;
      if (id) {
        recipients = await tx
          .update(invite)
          .set({ expiresAt })
          .where(and(eq(invite.workspaceId, workspaceId), eq(invite.id, id)))
          .returning();
        if (!recipients.length) throw new SkillError(404, "Invite not found.");
      } else {
        const input = await body(
          c,
          z.object({
            emails: z
              .array(z.string().trim().toLowerCase().pipe(z.email()))
              .min(1)
              .max(20),
          }),
        );
        const emails = [...new Set(input.emails)];
        const [existing] = await tx
          .select({ email: user.email })
          .from(user)
          .innerJoin(membership, eq(membership.userId, user.id))
          .where(
            and(
              eq(membership.workspaceId, workspaceId),
              inArray(sql`lower(${user.email})`, emails),
            ),
          )
          .limit(1);
        if (existing)
          throw new SkillError(
            409,
            existing.email.toLowerCase() + " is already in this workspace.",
          );
        recipients = [];
        for (const email of emails) {
          const values = {
            expiresAt,
            invitedBy: uid,
            token: randomBytes(32).toString("base64url"),
          };
          const [row] = await tx
            .insert(invite)
            .values({ workspaceId, email, ...values })
            .onConflictDoUpdate({
              target: [invite.workspaceId, invite.email],
              set: values,
            })
            .returning();
          recipients.push(row);
        }
      }
      const pending = await tx.$count(
        invite,
        and(
          eq(invite.workspaceId, workspaceId),
          gt(invite.expiresAt, new Date()),
        ),
      );
      if (pending > 100)
        throw new SkillError(400, "Use at most 100 pending invites.");
      const [by] = await tx
        .select({ name: user.name })
        .from(user)
        .where(eq(user.id, uid));
      const [dest] = await tx
        .select({ name: workspace.name })
        .from(workspace)
        .where(eq(workspace.id, workspaceId));
      return {
        list: await inviteList(tx, workspaceId),
        messages: recipients.map((row) =>
          inviteMessage(row.email, by.name, dest.name, row.token),
        ),
      };
    });
    const results = await Promise.allSettled(
      messages.map(async (message) => sender && (await sender(message))),
    );
    return c.json(
      api.inviteResult.parse({
        ...list,
        unsent: messages.flatMap((message, i) =>
          !sender || results[i].status === "rejected" ? message.to : [],
        ),
      }),
    );
  }
  app.post("/api/invites", (c) => deliver(c, c.get("userId")));
  app.post("/api/invites/:id/send", (c) =>
    deliver(c, c.get("userId"), c.req.param("id")),
  );
  app.delete("/api/invites/:id", async (c) => {
    await db.transaction(async (tx) => {
      const { workspaceId } = await memberContext(tx, c.get("userId"), true);
      const [row] = await tx
        .delete(invite)
        .where(
          and(
            eq(invite.workspaceId, workspaceId),
            eq(invite.id, c.req.param("id")),
          ),
        )
        .returning({ id: invite.id });
      if (!row) throw new SkillError(404, "Invite not found.");
    });
    return c.body(null, 204);
  });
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
        const [initial] = await tx
          .select()
          .from(invite)
          .where(eq(invite.token, token));
        if (!initial) throw new SkillError(404, "Invite not found.");
        for (const id of [
          ...new Set([
            initial.workspaceId,
            prior?.workspaceId ?? initial.workspaceId,
          ]),
        ].sort())
          await lockWorkspace(tx, id);
        const [used] = await tx
          .delete(invite)
          .where(and(eq(invite.token, token), gt(invite.expiresAt, new Date())))
          .returning();
        if (!used) throw new SkillError(404, "Invite not found.");
        const [dest] = await tx
          .select()
          .from(workspace)
          .where(eq(workspace.id, used.workspaceId));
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
          const stacks = await tx
            .select({ id: stack.id })
            .from(stack)
            .where(eq(stack.workspaceId, old.id))
            .limit(1);
          if (members.length > 1 || skills.length || stacks.length)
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
        const { name } = await body(c, api.named);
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
        await tx
          .delete(stackGrant)
          .where(
            and(eq(stackGrant.kind, "team"), eq(stackGrant.subjectId, id)),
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
  for (const path of ["/api/skills/*", "/api/stacks/*"])
    app.use(path, async (c, next) => {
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
  app.put("/api/skills/:name/files", async (c) =>
    c.json(
      api.summary.parse(
        await saveSkill(db, c.get("access"), c.req.param("name"), {
          kind: "files",
          ...(await body(
            c,
            z.object({
              files: z.array(api.file),
              message: api.agentSave.shape.message,
              base: z.number().int().positive().optional(),
            }),
          )),
        }),
      ),
    ),
  );
  app.put("/api/skills/:name", async (c) =>
    c.json(
      await saveSkill(db, c.get("access"), c.req.param("name"), {
        kind: "update",
        input: await body(c, api.updateSkill),
      }),
    ),
  );
  for (const resource of [skill, stack]) {
    const grant = resource === skill ? skillGrant : stackGrant;
    const key = grant === skillGrant ? skillGrant.skillId : stackGrant.stackId;
    app.on(
      ["GET", "PUT"],
      resource === skill
        ? "/api/skills/:name/access"
        : "/api/stacks/:name/access",
      async (c) =>
        c.json(
          await db.transaction(async (tx) => {
            const a = c.get("access");
            await lockWorkspace(tx, a.workspaceId);
            const { id, level, canDelete, canChangeAccess } =
              await skillPermission(tx, a, c.req.param("name"), resource);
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
                if (
                  !subjects.some((s) => s.kind === g.kind && s.id === subjectId)
                )
                  throw new SkillError(
                    400,
                    "Choose a subject in this workspace.",
                  );
                return { kind: g.kind, subjectId, level: g.level };
              });
              if (
                new Set(rows.map((g) => g.kind + ":" + g.subjectId)).size !==
                rows.length
              )
                throw new SkillError(400, "Choose each subject once.");
              await tx.delete(grant).where(eq(key, id));
              if (rows.length) {
                if (grant === skillGrant)
                  await tx
                    .insert(skillGrant)
                    .values(rows.map((r) => ({ ...r, skillId: id })));
                else
                  await tx
                    .insert(stackGrant)
                    .values(rows.map((r) => ({ ...r, stackId: id })));
              }
            }
            const grants = (
              await tx.select().from(grant).where(eq(key, id))
            ).map((g) => ({
              ...subjects.find(
                (s) => s.kind === g.kind && s.id === g.subjectId,
              )!,
              level: g.level,
            }));
            const permission =
              c.req.method === "PUT"
                ? await skillPermission(
                    tx,
                    a,
                    c.req.param("name"),
                    resource,
                  ).catch((e: unknown) => {
                    if (e instanceof SkillError && e.status === 404)
                      return null;
                    throw e;
                  })
                : { level, canChangeAccess, canDelete };
            return permission
              ? api.skillAccess.parse({
                  ...permission,
                  grants,
                  ...(resource === skill
                    ? (
                        await tx
                          .select({
                            link: permission.canChangeAccess
                              ? skill.link
                              : sql<
                                  true | null
                                >`case when ${skill.link} is not null then true end`,
                          })
                          .from(skill)
                          .where(eq(skill.id, id))
                      )[0]
                    : {}),
                })
              : null;
          }),
        ),
    );
  }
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

  app.get("/api/skills/:name/download", async (c) =>
    download(await readSkill(db, c.get("access"), c.req.param("name"))),
  );
  app.get("/api/skills/:name/versions", async (c) =>
    c.json(await history(db, c.get("access"), c.req.param("name"))),
  );
  app.get("/api/skills/:name/versions/:number", async (c) =>
    c.json(
      await db.transaction(
        async (tx) => {
          const { id } = await skillPermission(
            tx,
            c.get("access"),
            c.req.param("name"),
          );
          return historyVersion(
            tx,
            id,
            z.coerce.number().int().positive().parse(c.req.param("number")),
          );
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    ),
  );
  app.post("/api/skills/:name/restore", async (c) =>
    c.json(
      await saveSkill(db, c.get("access"), c.req.param("name"), {
        kind: "restore",
        ...(await body(c, z.object({ version: z.number().int().positive() }))),
      }),
    ),
  );
  app.put("/api/skills/:name/link", async (c) => {
    const a = c.get("access"),
      { enabled } = await body(c, z.object({ enabled: z.boolean() }));
    return c.json(
      await db.transaction(async (tx) => {
        await lockWorkspace(tx, a.workspaceId);
        const p = await skillPermission(tx, a, c.req.param("name"));
        requireEdit(p.level);
        const [row] = await tx
          .update(skill)
          .set({
            link: enabled
              ? sql`coalesce(${skill.link},${randomBytes(32).toString("base64url")})`
              : null,
          })
          .where(eq(skill.id, p.id))
          .returning({ token: skill.link });
        return row;
      }),
    );
  });
  app.get("/api/stacks", async (c) =>
    c.json(
      await db.transaction(
        async (tx) => {
          const p = await access(tx, c.get("access"), stack);
          const visible = await access(tx, c.get("access"));
          const visibleCount = tx
            .select({ total: count() })
            .from(stackSkill)
            .innerJoin(skill, eq(skill.id, stackSkill.skillId))
            .where(and(eq(stackSkill.stackId, stack.id), visible.scope));
          return tx
            .select({
              name: stack.name,
              description: stack.description,
              level: p.fields.access,
              skillCount: sql<number>`(${visibleCount})`.mapWith(Number),
            })
            .from(stack)
            .where(p.scope)
            .orderBy(stack.name);
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    ),
  );
  app.post("/api/stacks", async (c) => {
    const input = await body(
        c,
        api.createSkill.pick({ name: true, description: true }),
      ),
      a = c.get("access");
    return c.json(
      await db.transaction(async (tx) => {
        await lockWorkspace(tx, a.workspaceId);
        await access(tx, a, stack);
        const [row] = await tx
          .insert(stack)
          .values({ ...input, workspaceId: a.workspaceId, createdBy: a.userId })
          .onConflictDoNothing()
          .returning({ name: stack.name, description: stack.description });
        if (!row) throw new SkillError(409, "Choose another stack name.");
        return { ...row, level: "edit", canDelete: true, skills: [] };
      }),
      201,
    );
  });
  app.on(["GET", "PUT", "DELETE"], "/api/stacks/:name", async (c) => {
    const a = c.get("access");
    const result = await db.transaction(async (tx) => {
      await lockWorkspace(tx, a.workspaceId);
      const p = await skillPermission(tx, a, c.req.param("name"), stack);
      const where = eq(stack.id, p.id);
      if (c.req.method === "DELETE") {
        if (!p.canDelete)
          throw new SkillError(
            403,
            "Only the creator or an admin can delete this stack.",
          );
        await tx.delete(stack).where(where);
        return null;
      }
      if (c.req.method === "PUT") {
        requireEdit(p.level);
        const { description, skills } = await body(
          c,
          z.object({
            description: api.description.optional(),
            skills: z.array(api.skillName).optional(),
          }),
        );
        if (description)
          await tx.update(stack).set({ description }).where(where);
        if (skills) {
          if (new Set(skills).size !== skills.length)
            throw new SkillError(400, "Choose each skill once.");
          const rows = [];
          for (const [position, name] of skills.entries()) {
            const permission = await skillPermission(tx, a, name);
            requireEdit(permission.level);
            rows.push({ position, skillId: permission.id, stackId: p.id });
          }
          await tx.delete(stackSkill).where(eq(stackSkill.stackId, p.id));
          if (rows.length) await tx.insert(stackSkill).values(rows);
        }
      }
      const [row] = await tx
        .select({ name: stack.name, description: stack.description })
        .from(stack)
        .where(where);
      const names = await tx
        .select({ name: skill.name })
        .from(stackSkill)
        .innerJoin(skill, eq(stackSkill.skillId, skill.id))
        .where(eq(stackSkill.stackId, p.id))
        .orderBy(stackSkill.position);
      const summaries = new Map(
        (
          await skillSummaries(
            tx,
            a,
            false,
            false,
            names.map((s) => s.name),
          )
        ).map((s) => [s.name, s]),
      );
      return {
        ...row,
        level: p.level,
        canDelete: p.canDelete,
        skills: names.flatMap((s) => summaries.get(s.name) ?? []),
      };
    });
    return result ? c.json(result) : c.body(null, 204);
  });
  return app;
}
