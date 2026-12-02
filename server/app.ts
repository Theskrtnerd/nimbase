import { deleteAccount, workspaceFiles, discardUnused } from "./settings.js";
import { githubLink, publicArchive } from "./public-import.js";
import { recordFeedback, feedbackMessage } from "./feedback.js";
import { rateLimit } from "./db/schema.js";
import { github, installState, validState, matches } from "./github.js";
import { previewRepo, syncRepo, disconnectRepo } from "./github-sync.js";
import { githubRepo, githubInstallation } from "./db/schema.js";
import { upload } from "./uploads.js";
import { env } from "./env.js";
import { inviteMessage, sendEmail, type Sender } from "./email.js";
import { createHmac, randomBytes } from "node:crypto";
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
  stackState,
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
  linkedFiles,
  versionFiles,
  linkedStack,
  setPublicLink,
  skillPermission,
  requireEdit,
  requireLocal,
  lockWorkspace,
  type Db,
  listSkills,
  skillSummaries,
  usageReport,
  stackStatus,
  readSkill,
  detail as skillDetail,
  saveSkill,
  sameFiles,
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
  fetcher: typeof fetch = fetch,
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
  async function domainOffer(tx: Db, uid: string) {
    const [offer] = await tx
      .select({
        id: workspace.id,
        name: workspace.name,
        publicLinks: workspace.publicLinks,
      })
      .from(user)
      .innerJoin(
        workspace,
        sql`${workspace.joinDomain}=lower(split_part(${user.email},'@',2))`,
      )
      .where(and(eq(user.id, uid), eq(user.emailVerified, true)));
    return offer ?? null;
  }
  async function currentWorkspace(userId: string) {
    const [row] = await db
      .select({
        id: workspace.id,
        name: workspace.name,
        joinDomain: workspace.joinDomain,
        publicLinks: workspace.publicLinks,
        role: membership.role,
      })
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
  app.use("/api/github/*", async (c, next) =>
    env.GITHUB_APP_ID ? next() : c.notFound(),
  );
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
    if (identity) {
      c.set("userId", identity.userId);
      c.set("connector", identity);
    }
    return next();
  });
  const client = github(fetcher);
  app.post("/api/github/webhook", async (c) => {
    const body = Buffer.from(await c.req.arrayBuffer());
    if (
      !matches(
        c.req.header("x-hub-signature-256") ?? "",
        "sha256=" +
          createHmac("sha256", env.GITHUB_WEBHOOK_SECRET!)
            .update(body)
            .digest("hex"),
      )
    )
      return c.body(null, 401);
    const event = c.req.header("x-github-event"),
      payload = JSON.parse(body.toString());
    const installationId = String(payload.installation?.id);
    const pending: { id: string; workspaceId: string }[] = [];
    await db.transaction(async (tx) => {
      const [installation] = await tx
        .select()
        .from(githubInstallation)
        .where(eq(githubInstallation.id, installationId));
      if (!installation) return;
      await lockWorkspace(tx, installation.workspaceId);
      const repos = await tx
        .select()
        .from(githubRepo)
        .where(eq(githubRepo.installationId, installationId));
      for (const repo of repos) {
        if (
          (event === "installation" && payload.action === "deleted") ||
          (event === "installation_repositories" &&
            payload.repositories_removed?.some(
              (r: { id: number }) => String(r.id) === repo.repoId,
            ))
        )
          await disconnectRepo(tx, repo.id);
        else if (repo.repoId === String(payload.repository?.id)) {
          if (
            event === "push" &&
            payload.ref ===
              "refs/heads/" +
                (payload.repository.default_branch ?? repo.defaultBranch)
          )
            pending.push(repo);
          if (event === "repository" && payload.action === "renamed") {
            await tx
              .update(stack)
              .set({
                originUrl: "https://github.com/" + payload.repository.full_name,
              })
              .where(eq(stack.repoId, repo.id));
            await tx
              .update(githubRepo)
              .set({ fullName: payload.repository.full_name })
              .where(eq(githubRepo.id, repo.id));
          }
        }
      }
      if (event === "installation" && payload.action === "deleted")
        await tx
          .delete(githubInstallation)
          .where(eq(githubInstallation.id, installationId));
    });
    for (const repo of pending)
      await syncRepo(db, client, repo.id, repo.workspaceId);
    return c.body(null, 204);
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
  app.route("/", connectorRoutes(database, auth, currentWorkspace, sender));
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
    const current = account ? await currentWorkspace(account.id) : null;
    return c.json(
      api.session.parse({
        githubEnabled: Boolean(env.GITHUB_APP_ID),
        legal:
          env.TERMS_URL && env.PRIVACY_URL
            ? { terms: env.TERMS_URL, privacy: env.PRIVACY_URL }
            : null,
        user: account ?? null,
        workspace: current,
        offer:
          account && !current ? await domainOffer(db, account.id) : undefined,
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
    return archive(value.name, [value]);
  }
  function archive(
    filename: string,
    skills: { name: string; files: { path: string; content: string }[] }[],
  ) {
    const archive = zipSync(
      Object.fromEntries(
        skills.flatMap((value) =>
          value.files.map((f) => [
            value.name + "/" + f.path,
            strToU8(f.content),
          ]),
        ),
      ),
      { level: 0 },
    );
    return new Response(new Uint8Array(archive), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="' + filename + '.zip"',
      },
    });
  }
  app.get("/api/public/skills/:token", async (c) =>
    c.json(await publicSkill(db, c.req.param("token"))),
  );
  app.get("/api/public/skills/:token/download", async (c) =>
    download(await publicSkill(db, c.req.param("token"))),
  );
  for (const suffix of [
    "",
    "/download",
    "/skills/:member",
    "/skills/:member/download",
  ]) {
    app.get("/api/public/stacks/:token" + suffix, async (c) =>
      db.transaction(
        async (tx) => {
          const source = await linkedStack(tx, c.req.param("token")!);
          const { name, description, workspace, members } = source;
          const member = c.req.param("member");
          if (member) {
            const row = members.find((m) => m.name === member);
            if (!row) throw new SkillError(404, "This link is not available.");
            const value = {
              name: row.name,
              description: row.description,
              version: row.version,
              createdAt: row.createdAt,
              ...(await linkedFiles(tx, row.id)),
            };
            return suffix.endsWith("/download")
              ? download(value)
              : c.json(value);
          }
          if (suffix)
            return archive(
              name,
              await Promise.all(
                members.map(async (m) => ({
                  name: m.name,
                  files: await versionFiles(tx, m.id),
                })),
              ),
            );
          return c.json({
            name,
            description,
            workspace,
            updatedAt: members.reduce(
              (last, m) => (m.createdAt > last ? m.createdAt : last),
              source.createdAt,
            ),
            skills: members.map((m) => ({
              name: m.name,
              description: m.description,
              version: m.version,
            })),
          });
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    );
  }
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
    if (!uid && c.req.path === "/api/github/callback")
      return c.redirect("/integrations?github=failed");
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
  app.get("/api/github/install", async (c) =>
    db.transaction(async (tx) => {
      const member = await memberContext(tx, c.get("userId"), true);
      return c.redirect(
        "https://github.com/apps/" +
          encodeURIComponent(env.GITHUB_APP_SLUG!) +
          "/installations/new?state=" +
          installState(member),
      );
    }),
  );
  app.get("/api/github/callback", async (c) => {
    try {
      const outcome = await (async () => {
        const member = await db.transaction((tx) =>
          memberContext(tx, c.get("userId"), true),
        );
        const q = c.req.query();
        if (!validState(q.state ?? "", member)) return "failed";
        if (q.setup_action === "request") return "pending";
        if (!q.code || !/^\d+$/.test(q.installation_id)) return "failed";
        const account = await client.authorized(q.code, q.installation_id);
        if (!account) return "failed";
        return db.transaction(async (tx) => {
          const now = await memberContext(tx, c.get("userId"), true);
          if (now.workspaceId !== member.workspaceId) return "failed";
          await tx
            .insert(githubInstallation)
            .values({
              id: q.installation_id,
              account,
              workspaceId: member.workspaceId,
              connectedBy: member.userId,
            })
            .onConflictDoNothing();
          const [record] = await tx
            .select()
            .from(githubInstallation)
            .where(eq(githubInstallation.id, q.installation_id));
          return record.workspaceId === member.workspaceId
            ? "connected"
            : "failed";
        });
      })();
      return c.redirect("/integrations?github=" + outcome);
    } catch {
      return c.redirect("/integrations?github=failed");
    }
  });
  async function repoStacks(workspaceId: string, ids: string[]) {
    return db
      .select({
        repoId: stack.repoId,
        name: stack.name,
        skillCount: sql<number>`(select count(*)::int from ${stackSkill} where ${stackSkill.stackId}=${stack.id})`,
        owner: user.name,
        audience: sql<
          string | null
        >`(select case when bool_or(${stackGrant.kind}='workspace') then 'Everyone at ' || ${workspace.name} else string_agg(case when ${stackGrant.kind}='team' then (select ${team.name} from ${team} where ${team.id}=${stackGrant.subjectId}) || ' team' else (select ${user.name} from ${user} where ${user.id}=${stackGrant.subjectId}) end, ', ' order by ${stackGrant.kind},${stackGrant.subjectId}) end from ${stackGrant} where ${stackGrant.stackId}=${stack.id})`,
      })
      .from(stack)
      .innerJoin(workspace, eq(workspace.id, stack.workspaceId))
      .leftJoin(user, eq(user.id, stack.createdBy))
      .where(
        and(eq(stack.workspaceId, workspaceId), inArray(stack.repoId, ids)),
      )
      .orderBy(stack.name);
  }
  async function repoRows(
    installation: typeof githubInstallation.$inferSelect,
  ) {
    const visible = await client.repos(await client.token(installation.id));
    const connected = await db
      .select()
      .from(githubRepo)
      .where(
        and(
          eq(githubRepo.installationId, installation.id),
          eq(githubRepo.workspaceId, installation.workspaceId),
        ),
      );
    const counts = await db
      .select({ id: skill.repoId, n: count() })
      .from(skill)
      .where(eq(skill.workspaceId, installation.workspaceId))
      .groupBy(skill.repoId);
    const linkedStacks = await repoStacks(
      installation.workspaceId,
      connected.map((r) => r.id),
    );
    return visible.map((repo) => {
      const row = connected.find((r) => r.repoId === String(repo.id));
      return {
        repoId: String(repo.id),
        installationId: installation.id,
        account: installation.account,
        fullName: repo.full_name,
        private: repo.private,
        defaultBranch: repo.default_branch,
        legacy: !!row && !row.selection,
        stacks: linkedStacks.filter((s) => s.repoId === row?.id),
        connected: Boolean(row),
        id: row?.id ?? null,
        skillCount: counts.find((c) => c.id === row?.id)?.n ?? 0,
        syncedAt: row?.syncedAt ?? null,
        ...readSyncReport(row?.problems),
      };
    });
  }
  function readSyncReport(value: string | null | undefined) {
    try {
      return api.repoSyncReport.parse(JSON.parse(value ?? "null"));
    } catch {
      return { problems: [], warnings: [] };
    }
  }
  app.get("/api/github/repos", async (c) => {
    const member = await db.transaction((tx) =>
      memberContext(tx, c.get("userId"), true),
    );
    const installs = await db
      .select()
      .from(githubInstallation)
      .where(eq(githubInstallation.workspaceId, member.workspaceId));
    return c.json(
      await Promise.all(
        installs.map(async (i) => ({
          installationId: i.id,
          account: i.account,
          repos: await repoRows(i),
        })),
      ),
    );
  });
  app.on(
    "POST",
    ["/api/github/repos", "/api/github/repos/preview"],
    async (c) => {
      const input = await body(
        c,
        z.object({
          installationId: z.string(),
          repoId: z.string(),
          choices: z.array(api.connectionChoice).nonempty().optional(),
          sha: z.string().optional(),
        }),
      );

      const member = await db.transaction((tx) =>
        memberContext(tx, c.get("userId"), true),
      );
      const [installation] = await db
        .select()
        .from(githubInstallation)
        .where(
          and(
            eq(githubInstallation.id, input.installationId),
            eq(githubInstallation.workspaceId, member.workspaceId),
          ),
        );
      if (!installation) throw new SkillError(404, "Installation not found.");
      const visible = (await repoRows(installation)).find(
        (r) => r.repoId === input.repoId,
      );
      if (!visible) throw new SkillError(404, "Repository not found.");
      const preview =
        c.req.path.endsWith("/preview") || input.choices
          ? await previewRepo(client, visible.fullName, installation.id)
          : null;
      if (c.req.path.endsWith("/preview")) return c.json(preview);
      if (!input.choices && !visible.legacy)
        throw new SkillError(400, "Choose which skills to connect.");
      if (preview && preview.sha !== input.sha)
        throw new SkillError(409, "The repo changed. Open the dialog again.");
      const connection = await db.transaction(async (tx) => {
        const now = await memberContext(tx, c.get("userId"), true);
        const [linked] = await tx
          .select()
          .from(githubInstallation)
          .where(
            and(
              eq(githubInstallation.id, input.installationId),
              eq(githubInstallation.workspaceId, now.workspaceId),
            ),
          );
        if (!linked || now.workspaceId !== member.workspaceId)
          throw new SkillError(404, "Installation not found.");
        if (!input.choices) {
          if (!visible.id) throw new SkillError(404, "Repository not found.");
          return { id: visible.id };
        }
        const [repo] = await tx
          .insert(githubRepo)
          .values({
            installationId: input.installationId,
            repoId: input.repoId,
            workspaceId: member.workspaceId,
            connectedBy: member.userId,
            fullName: visible.fullName,
            defaultBranch: visible.defaultBranch,
          })
          .onConflictDoNothing()
          .returning();
        const id = repo?.id ?? visible.id;
        if (!id) throw new SkillError(409, "Repository already connected.");
        if (!preview) throw new SkillError(400, "Preview the repo first.");
        const [current] = await tx
          .select()
          .from(githubRepo)
          .where(eq(githubRepo.id, id));
        if (!current || current.selection)
          throw new SkillError(409, "Repository already connected.");
        const { people, teams } = await directory(tx, now.workspaceId);
        const picked = new Set<string>();
        const existing = await tx
          .select()
          .from(skill)
          .where(eq(skill.repoId, id));
        for (const choice of input.choices) {
          const group = preview.groups.find((g) => g.folder === choice.folder);
          if (!group?.folders.length || picked.has(choice.folder))
            throw new SkillError(400, "Choose each plugin once.");
          picked.add(choice.folder);
          if (
            choice.grants.some((g) =>
              g.kind === "workspace"
                ? g.subjectId !== now.workspaceId
                : g.kind === "user"
                  ? !people.some((p) => p.id === g.subjectId)
                  : !teams.some((t) => t.id === g.subjectId),
            )
          )
            throw new SkillError(400, "Choose a subject in this workspace.");
          if (
            new Set(choice.grants.map((g) => g.kind + ":" + g.subjectId))
              .size !== choice.grants.length
          )
            throw new SkillError(400, "Choose each subject once.");
          if (preview.kind !== "Skill") {
            const [row] = await tx
              .insert(stack)
              .values({
                repoId: id,
                folder: group.folder,
                name: choice.name,
                description: (group.description.trim() || choice.name).slice(
                  0,
                  1024,
                ),
                workspaceId: now.workspaceId,
                createdBy: now.userId,
                defaultOn: !repo,
                originUrl: "https://github.com/" + visible.fullName,
              })
              .onConflictDoNothing()
              .returning();
            if (!row) throw new SkillError(409, "Choose another stack name.");
            if (choice.grants.length)
              await tx.insert(stackGrant).values(
                choice.grants.map((g) => ({
                  ...g,
                  stackId: row.id,
                  sharedBy: now.userId,
                  level: "use" as const,
                })),
              );
          }
          for (const old of existing) {
            if (!group.folders.includes(old.folder ?? "")) continue;
            await tx
              .delete(skillGrant)
              .where(
                and(
                  eq(skillGrant.skillId, old.id),
                  eq(skillGrant.kind, "workspace"),
                ),
              );
            if (preview.kind === "Skill" && choice.grants.length)
              await tx
                .insert(skillGrant)
                .values(
                  choice.grants.map((g) => ({
                    ...g,
                    skillId: old.id,
                    level: "use" as const,
                  })),
                )
                .onConflictDoNothing();
          }
        }
        const adopted = new Set(
          preview.groups
            .filter((g) => picked.has(g.folder))
            .flatMap((g) => g.folders),
        );
        for (const old of existing) {
          if (!adopted.has(old.folder ?? ""))
            await tx
              .update(skill)
              .set({ repoId: null, folder: null, treeSha: null })
              .where(eq(skill.id, old.id));
        }
        await tx
          .update(githubRepo)
          .set({
            selection: JSON.stringify({
              kind: preview.kind,
              grants: preview.kind === "Skill" ? input.choices[0].grants : [],
            }),
          })
          .where(eq(githubRepo.id, id));
        const result = await syncRepo(
          tx,
          client,
          id,
          now.workspaceId,
          preview.sha,
        );
        return { id, result };
      });
      const { id } = connection;
      const result =
        connection.result ??
        (await syncRepo(db, client, id, member.workspaceId));
      const [row] = await db
        .select()
        .from(githubRepo)
        .where(eq(githubRepo.id, id));
      if (!row) throw new SkillError(404, "Repository not found.");
      const [total] = await db
        .select({ n: count() })
        .from(skill)
        .where(eq(skill.repoId, id));
      return c.json({
        ...visible,
        stacks: await repoStacks(member.workspaceId, [id]),
        legacy: !row.selection,
        id,
        connected: true,
        syncedAt: row.syncedAt,
        ...readSyncReport(row.problems),
        skillCount: total.n,
        ...result,
      });
    },
  );
  app.post("/api/github/repos/:id/sync", async (c) => {
    const member = await db.transaction((tx) =>
      memberContext(tx, c.get("userId"), true),
    );
    return c.json(
      await syncRepo(db, client, c.req.param("id"), member.workspaceId),
    );
  });
  app.delete("/api/github/repos/:id", async (c) => {
    await db.transaction(async (tx) => {
      const member = await memberContext(tx, c.get("userId"), true);
      const [repo] = await tx
        .select()
        .from(githubRepo)
        .where(
          and(
            eq(githubRepo.id, c.req.param("id")),
            eq(githubRepo.workspaceId, member.workspaceId),
          ),
        );
      if (!repo) throw new SkillError(404, "Repository not found.");
      await disconnectRepo(tx, repo.id);
    });
    return c.body(null, 204);
  });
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
          return api.workspace.parse({ ...dest, role: member.role });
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
        return api.workspace.parse({ ...dest, role: "member" });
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
  app.post("/api/feedback", async (c) => {
    const { message } = await body(c, z.object({ message: feedbackMessage }));
    const userId = c.get("userId"),
      ws = await currentWorkspace(userId);
    if (!ws) throw new SkillError(403, "Join a workspace first.");
    await recordFeedback(
      db,
      { userId, workspaceId: ws.id },
      null,
      message,
      sender,
    );
    return c.body(null, 204);
  });
  app.patch("/api/account", async (c) => {
    const { name } = await body(c, api.createWorkspace);
    await db
      .update(user)
      .set({ name })
      .where(eq(user.id, c.get("userId")));
    return c.json({ name });
  });
  app.post("/api/workspaces/join", async (c) => {
    const { id } = await body(c, z.object({ id: z.string() })),
      uid = c.get("userId");
    return c.json(
      await db.transaction(async (tx) => {
        await lockWorkspace(tx, id);
        const offer = await domainOffer(tx, uid);
        if (!offer || offer.id !== id)
          throw new SkillError(403, "Workspace unavailable.");
        const [joined] = await tx
          .insert(membership)
          .values({ workspaceId: id, userId: uid, role: "member" })
          .onConflictDoNothing()
          .returning();
        if (!joined)
          throw new SkillError(409, "You already belong to a workspace.");
        return { ...offer, role: joined.role };
      }),
    );
  });
  app.patch("/api/workspace", async (c) => {
    const settings = await body(
      c,
      api.createWorkspace
        .partial()
        .extend({
          joinDomain: z.string().trim().toLowerCase().optional(),
          publicLinks: z.boolean().optional(),
        })
        .strict()
        .refine((v) => Object.keys(v).length > 0),
    );
    return c.json(
      await db.transaction(async (tx) => {
        const m = await memberContext(tx, c.get("userId"), true);
        if (settings.joinDomain) {
          const [person] = await tx
            .select()
            .from(user)
            .where(eq(user.id, m.userId));
          const refused =
            "gmail.com googlemail.com outlook.com hotmail.com live.com yahoo.com icloud.com me.com proton.me protonmail.com aol.com gmx.com mail.com zoho.com yandex.com qq.com 163.com".split(
              " ",
            );
          if (
            !person.emailVerified ||
            person.email.split("@")[1]?.toLowerCase() !== settings.joinDomain ||
            refused.includes(settings.joinDomain)
          )
            throw new SkillError(400, "Use your verified work email domain.");
        }
        try {
          const [row] = await tx
            .update(workspace)
            .set({
              ...settings,
              joinDomain:
                settings.joinDomain === "" ? null : settings.joinDomain,
            })
            .where(eq(workspace.id, m.workspaceId))
            .returning();
          return api.workspace.parse({ ...row, role: m.role });
        } catch (error) {
          if (
            error instanceof Error &&
            (error.cause as { code?: string })?.code === "23505"
          )
            throw new SkillError(409, "Domain already in use.");
          throw error;
        }
      }),
    );
  });
  app.get("/api/workspace/export", async (c) =>
    db.transaction(async (tx) => {
      const m = await memberContext(tx, c.get("userId"), true),
        a = { workspaceId: m.workspaceId, userId: m.userId };
      const names = await tx
        .select({ name: skill.name })
        .from(skill)
        .where(eq(skill.workspaceId, m.workspaceId));
      const skills = [];
      const permission = await access(tx, a);
      for (const { name } of names)
        skills.push(await skillDetail(tx, permission, name));
      return archive("skills", skills);
    }),
  );
  app.delete("/api/workspace", async (c) => {
    const { name } = await body(c, z.object({ name: z.string() }));
    await db.transaction(async (tx) => {
      const m = await memberContext(tx, c.get("userId"), true);
      const hashes = await workspaceFiles(tx, m.workspaceId);
      const removed = await tx
        .delete(workspace)
        .where(and(eq(workspace.id, m.workspaceId), eq(workspace.name, name)))
        .returning();
      if (!removed.length)
        throw new SkillError(400, "Workspace name does not match.");
      await discardUnused(tx, hashes);
    });
    return c.body(null, 204);
  });
  app.delete("/api/account", async (c) => {
    const uid = c.get("userId");
    await db.transaction(async (tx) => {
      await deleteAccount(tx, uid);
    });
    return c.body(null, 204);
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
      return api.workspace.parse({ ...row, role: member.role });
    });
    return c.json(result, 201);
  });
  for (const path of [
    "/api/usage",
    "/api/skills/*",
    "/api/stacks/*",
    "/api/imports/*",
  ])
    app.use(path, async (c, next) => {
      const userId = c.get("userId");
      const row = await currentWorkspace(userId);
      if (!row) throw new SkillError(403, "Join a workspace first.");
      c.set("access", { workspaceId: row.id, userId });
      await next();
    });
  for (const route of [
    "/api/imports/github*",
    "/api/imports/stack/:token",
    "/api/stacks/:name/update-from-origin*",
  ])
    app.use(route, async (c, next) => {
      if (c.req.method === "GET") return next();
      const now = Date.now(),
        key = "github-import:" + c.get("userId");
      const expired = sql`${rateLimit.lastRequest} <= ${now - 60000}`;
      const [row] = await db
        .insert(rateLimit)
        .values({ key, count: 1, lastRequest: now })
        .onConflictDoUpdate({
          target: rateLimit.key,
          set: {
            count: sql`case when ${expired} then 1 else ${rateLimit.count}+1 end`,
            lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
          },
        })
        .returning();
      if (row.count > 10)
        return c.json({ message: "Try again in a minute." }, 429);
      await next();
    });
  const stackInput = api.createSkill.pick({ name: true, description: true });
  async function createStack(
    tx: Db,
    a: Access,
    input: z.infer<typeof stackInput> &
      Partial<
        Pick<
          typeof stack.$inferInsert,
          "originUrl" | "originSha" | "originVersion"
        >
      >,
  ) {
    await access(tx, a, stack);
    const [row] = await tx
      .insert(stack)
      .values({ ...input, workspaceId: a.workspaceId, createdBy: a.userId })
      .onConflictDoNothing()
      .returning({
        id: stack.id,
        name: stack.name,
        description: stack.description,
      });
    if (!row) throw new SkillError(409, "Choose another stack name.");
    return row;
  }
  app.on(["GET", "POST"], "/api/imports/stack/:token", async (c) => {
    const a = c.get("access");
    return db.transaction(
      async (tx) => {
        await lockWorkspace(tx, a.workspaceId);
        const source = await linkedStack(tx, c.req.param("token"));
        const names = source.members.map((m) => m.name);
        const taken = (
          await tx
            .select({ name: skill.name })
            .from(skill)
            .where(
              and(
                eq(skill.workspaceId, a.workspaceId),
                inArray(skill.name, names),
              ),
            )
        ).map((s) => s.name);
        const local = source.workspaceId === a.workspaceId;
        if (c.req.method === "GET") {
          const policy = await access(tx, a, stack);
          const open =
            local &&
            (
              await tx
                .select({ id: stack.id })
                .from(stack)
                .where(and(eq(stack.id, source.id), policy.scope))
            ).length > 0;
          return c.json({ taken, open, local });
        }
        if (local) throw new SkillError(403, "Choose a different workspace.");
        const input = await body(
          c,
          z.object({
            name: api.skillName,
            names: z.array(api.skillName).min(1),
          }),
        );
        const selected = source.members.filter(
          (m) => input.names.includes(m.name) && !taken.includes(m.name),
        );
        if (!selected.length)
          throw new SkillError(409, "No skills available to add.");
        const created = await createStack(tx, a, {
          name: input.name,
          description: source.description,
        });
        for (const [position, m] of selected.entries()) {
          const files = await versionFiles(tx, m.id);
          await saveSkill(tx, a, m.name, {
            kind: "files",
            files,
            createOnly: true,
            message: "Copied from " + source.workspace + " / " + source.name,
          });
          const [added] = await tx
            .select({ id: skill.id })
            .from(skill)
            .where(
              and(eq(skill.workspaceId, a.workspaceId), eq(skill.name, m.name)),
            );
          await tx
            .insert(stackSkill)
            .values({ stackId: created.id, skillId: added.id, position });
        }
        return c.json(
          {
            stack: created.name,
            skipped: input.names.filter(
              (n) => !selected.some((m) => m.name === n),
            ),
          },
          201,
        );
      },
      { isolationLevel: "repeatable read" },
    );
  });
  for (const preview of [true, false])
    app.post("/api/imports/github" + (preview ? "/preview" : ""), async (c) => {
      const input = await body(
        c,
        z.object({
          url: z.string(),
          names: preview ? z.array(z.string()).optional() : z.array(z.string()),
          stack: stackInput.optional(),
        }),
      );
      const { url, names } = input;
      const archive = await publicArchive(url, fetcher),
        a = c.get("access");
      if (archive.plugins) {
        if (!preview)
          throw new SkillError(400, "Choose a plugin link to import.");
        return c.json({
          repo: archive.repo,
          ref: archive.ref,
          folder: archive.folder,
          sha: archive.sha,
          plugins: archive.plugins,
        });
      }
      return db.transaction(async (tx) => {
        await lockWorkspace(tx, a.workspaceId);
        const policy = await access(tx, a);
        const created =
          !preview && input.stack
            ? await createStack(tx, a, {
                ...input.stack,
                originUrl: archive.url,
                originSha: archive.sha,
                originVersion: archive.plugin?.version,
              })
            : undefined;
        const existing = await tx
          .select({
            id: skill.id,
            name: skill.name,
            originUrl: skill.originUrl,
            level: policy.fields.access,
          })
          .from(skill)
          .where(
            and(
              eq(skill.workspaceId, a.workspaceId),
              inArray(
                skill.name,
                archive.skills.map((item) => item.name),
              ),
            ),
          );
        const taken = new Set(existing.map((s) => s.name));
        const editable = new Map(
          existing.filter((s) => s.level === "edit").map((s) => [s.name, s]),
        );
        const imported: string[] = [],
          skipped: string[] = [],
          members: string[] = [],
          skills = [];
        for (const item of archive.skills) {
          const { name, folder, description } = item;
          const reason =
            item.reason ??
            (taken.has(name)
              ? "A skill with this name already exists"
              : undefined);
          const match = editable.get(name);
          const reusable = !item.reason && match?.originUrl === item.url;
          skills.push({
            name,
            folder,
            description,
            reason,
            reasonCode: item.reasonCode ?? (reason ? "nameTaken" : undefined),
            reusable: reusable || undefined,
            skipped: item.skipped,
          });
          if (!reason) taken.add(name);
          if (preview || !names?.includes(name)) continue;
          if (reusable && created) {
            members.push(match.id);
            continue;
          }
          if (reason) {
            skipped.push(name + ": " + reason);
            continue;
          }
          const saved = await saveSkill(tx, a, name, {
            kind: "files",
            files: item.files,
            message: "Import from " + archive.repo,
          });
          const [added] = await tx
            .update(skill)
            .set({
              originUrl: item.url,
              originSha: archive.sha,
              originVersion: saved.version,
            })
            .where(
              and(eq(skill.workspaceId, a.workspaceId), eq(skill.name, name)),
            )
            .returning({ id: skill.id });
          imported.push(name);
          members.push(added.id);
          skipped.push(...item.skipped);
        }
        for (const name of names ?? [])
          if (!skills.some((s) => s.name === name))
            skipped.push(name + ": Skill not found.");
        if (created && members.length) {
          await tx.insert(stackSkill).values(
            members.map((skillId, position) => ({
              stackId: created.id,
              skillId,
              position,
            })),
          );
        }
        return c.json(
          preview
            ? {
                repo: archive.repo,
                ref: archive.ref,
                folder: archive.folder,
                sha: archive.sha,
                plugin: archive.plugin,
                leftOut: archive.leftOut,
                skills,
              }
            : { imported, skipped, stack: created?.name },
        );
      });
    });
  app.post("/api/skills/:name/update-from-origin", async (c) => {
    const name = c.req.param("name"),
      a = c.get("access");
    const live = await readSkill(db, a, name);
    requireEdit(live.access);
    if (!live.origin)
      throw new SkillError(400, "This skill has no import source.");
    const archive = await publicArchive(live.origin.url, fetcher);
    const item = archive.skills.find((s) => s.folder === archive.folder);
    if (!item || item.reason)
      throw new SkillError(
        400,
        item?.reason ?? "The source folder has no SKILL.md.",
      );
    return db.transaction(async (tx) => {
      await lockWorkspace(tx, a.workspaceId);
      const [current] = await tx
        .select()
        .from(skill)
        .where(and(eq(skill.workspaceId, a.workspaceId), eq(skill.name, name)));
      if (current?.originUrl !== live.origin?.url)
        throw new SkillError(409, "The source changed.");
      let unchanged = false;
      const saved = await saveSkill(
        tx,
        a,
        name,
        {
          kind: "files",
          base: live.version,
          files: item.files,
          message: "Update from " + archive.repo,
        },
        null,
        () => {
          unchanged = true;
        },
      );
      await tx
        .update(skill)
        .set({ originSha: archive.sha, originVersion: saved.version })
        .where(eq(skill.id, current.id));
      return c.json({
        message: unchanged ? "Already up to date." : "Updated from GitHub.",
      });
    });
  });
  app.get("/api/skills", async (c) =>
    c.json(
      await listSkills(
        db,
        c.get("access"),
        api.listQuery.parse(c.req.query()).created === "me",
        c.req.query("shared") === "me",
        !!c.get("connector"),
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
  function days(value?: string) {
    return Number(z.enum(["7", "30", "90"]).parse(value ?? "30"));
  }
  app.get("/api/usage", async (c) =>
    c.json(
      await db.transaction(
        (tx) => usageReport(tx, c.get("access"), days(c.req.query("window"))),
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    ),
  );
  app.get("/api/skills/:name", async (c) =>
    c.json(
      api.skillDetail.parse(
        await readSkill(
          db,
          c.get("access"),
          c.req.param("name"),
          !!c.get("connector"),
          days(c.req.query("window")),
        ),
      ),
    ),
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
              createOnly: z.boolean().optional(),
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
              if (
                resource === stack &&
                grants.some((g) => g.level === "edit") &&
                (await tx.select().from(stack).where(eq(stack.id, id)))[0]
                  ?.repoId
              )
                throw new SkillError(
                  400,
                  "Connected stacks grant can use access.",
                );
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
              const prior =
                grant === stackGrant
                  ? await tx
                      .select()
                      .from(stackGrant)
                      .where(eq(stackGrant.stackId, id))
                  : [];
              await tx.delete(grant).where(eq(key, id));
              if (rows.length) {
                if (grant === skillGrant)
                  await tx
                    .insert(skillGrant)
                    .values(rows.map((r) => ({ ...r, skillId: id })));
                else
                  await tx.insert(stackGrant).values(
                    rows.map((r) => {
                      const previous = prior.find(
                        (g) => g.kind === r.kind && g.subjectId === r.subjectId,
                      );
                      return {
                        ...r,
                        stackId: id,
                        sharedBy: previous ? previous.sharedBy : a.userId,
                      };
                    }),
                  );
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
                  publicLinks: ws.publicLinks,
                  grants,
                  ...(ws.publicLinks
                    ? (
                        await tx
                          .select({
                            link: permission.canChangeAccess
                              ? resource.link
                              : sql<
                                  true | null
                                >`case when ${resource.link} is not null then true end`,
                          })
                          .from(resource)
                          .where(eq(resource.id, id))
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
      await requireLocal(tx, p.id);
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
    download(
      await readSkill(
        db,
        c.get("access"),
        c.req.param("name"),
        !!c.get("connector"),
      ),
    ),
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
  for (const resource of [skill, stack])
    app.put(
      resource === skill ? "/api/skills/:name/link" : "/api/stacks/:name/link",
      async (c) => {
        const a = c.get("access"),
          { enabled } = await body(c, z.object({ enabled: z.boolean() }));
        return c.json(
          await setPublicLink(db, a, c.req.param("name"), enabled, resource),
        );
      },
    );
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
              ...stackStatus(c.get("access")),
              createdByMe: p.fields.createdByMe,
              creator: user.name,
              originUrl: stack.originUrl,
              skillCount: sql<number>`(${visibleCount})`.mapWith(Number),
            })
            .from(stack)
            .leftJoin(user, eq(user.id, stack.createdBy))
            .where(p.scope)
            .orderBy(stack.name);
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    ),
  );
  app.post("/api/stacks", async (c) => {
    const input = await body(c, stackInput),
      a = c.get("access");
    return c.json(
      await db.transaction(async (tx) => {
        await lockWorkspace(tx, a.workspaceId);
        const { name, description } = await createStack(tx, a, input);
        return {
          name,
          description,
          level: "edit",
          canDelete: true,
          skills: [],
        };
      }),
      201,
    );
  });
  for (const preview of [true, false])
    app.post(
      "/api/stacks/:name/update-from-origin" + (preview ? "/preview" : ""),
      async (c) => {
        const a = c.get("access"),
          name = c.req.param("name")!;
        const input = preview
          ? undefined
          : await body(
              c,
              z.object({
                sha: z.string(),
                add: z.array(z.string()),
                update: z.array(z.string()),
                remove: z.array(z.string()),
              }),
            );
        const permission = await skillPermission(db, a, name, stack);
        requireEdit(permission.level);
        const [source] = await db
          .select()
          .from(stack)
          .where(eq(stack.id, permission.id));
        if (source?.repoId) throw new SkillError(403, "Edited in GitHub.");
        if (!source?.originUrl)
          throw new SkillError(400, "This stack has no import source.");
        const archive = await publicArchive(source.originUrl, fetcher);
        if (input && input.sha !== archive.sha)
          throw new SkillError(
            409,
            "The source changed. Check for updates again.",
          );
        if (archive.plugins)
          throw new SkillError(400, "Choose a plugin link to import.");
        return db.transaction(async (tx) => {
          await lockWorkspace(tx, a.workspaceId);
          const p = await skillPermission(tx, a, name, stack);
          requireEdit(p.level);
          if (p.id !== source.id)
            throw new SkillError(409, "The stack changed.");
          const policy = await access(tx, a);
          const members = await tx
            .select({
              id: skill.id,
              name: skill.name,
              description: skill.description,
              url: skill.originUrl,
              baseline: skill.originVersion,
              visible: sql<boolean>`${policy.scope}`,
              position: stackSkill.position,
            })
            .from(stackSkill)
            .innerJoin(skill, eq(skill.id, stackSkill.skillId))
            .where(eq(stackSkill.stackId, p.id))
            .orderBy(stackSkill.position);
          let position = (members.at(-1)?.position ?? -1) + 1,
            unchanged = 0,
            remaining = false;
          const existing = await tx
            .select({
              id: skill.id,
              name: skill.name,
              url: skill.originUrl,
              baseline: skill.originVersion,
              level: policy.fields.access,
            })
            .from(skill)
            .where(
              and(
                eq(skill.workspaceId, a.workspaceId),
                inArray(
                  skill.name,
                  archive.skills.map((s) => s.name),
                ),
              ),
            );
          type Row = {
            name: string;
            description: string;
            reason?: string;
            reasonCode?: string;
            edited?: boolean;
          };
          const added: Row[] = [],
            changed: Row[] = [],
            removed: Row[] = [],
            skipped: string[] = [];
          const requests = {
            add: new Set(input?.add),
            update: new Set(input?.update),
            remove: new Set(input?.remove),
          };
          function select(group: keyof typeof requests, row: Row) {
            const selected = requests[group].delete(row.name);
            if (selected && row.reason)
              skipped.push(row.name + ": " + row.reason);
            if (!selected && !row.reason) remaining = true;
            return selected && !row.reason;
          }
          async function matchesSource(
            files: (typeof archive.skills)[number]["files"],
            live: Awaited<ReturnType<typeof skillDetail>>,
            stored: { id: string; baseline: number | null },
          ) {
            if (sameFiles(files, live.files)) return true;
            if (stored.baseline === null || stored.baseline === live.version)
              return false;
            const baseline = await historyVersion(
              tx,
              stored.id,
              stored.baseline,
            );
            return sameFiles(files, baseline.files);
          }
          const taken = new Set(existing.map((s) => s.name));
          for (const item of archive.skills) {
            const member = members.find((s) => s.url === item.url);
            const row: Row = {
              name: member?.name ?? item.name,
              description: item.description,
              reason: item.reason,
              reasonCode: item.reasonCode,
            };
            let base: number | undefined;
            if (member) {
              if (!member.visible) continue;
              const live = await skillDetail(tx, policy, member.name);
              row.edited =
                member.baseline === null || live.version > member.baseline;
              if (
                !item.reason &&
                (await matchesSource(item.files, live, member))
              ) {
                unchanged++;
                continue;
              }
              if (live.access !== "edit") row.reason = "Cannot edit";
              else if (item.name !== member.name)
                row.reason = "Source name changed";
              changed.push(row);
              if (!select("update", row)) continue;
              base = live.version;
            } else {
              const reuse = existing.find(
                (s) =>
                  s.name === item.name &&
                  s.url === item.url &&
                  s.level === "edit",
              );
              if (!reuse && !row.reason && taken.has(item.name)) {
                row.reason = "A skill with this name already exists";
                row.reasonCode = "nameTaken";
              }
              if (!row.reason) taken.add(item.name);
              added.push(row);
              if (!select("add", row)) continue;
              if (reuse) {
                if (
                  !(await matchesSource(
                    item.files,
                    await skillDetail(tx, policy, reuse.name),
                    reuse,
                  ))
                )
                  remaining = true;
                await tx.insert(stackSkill).values({
                  stackId: p.id,
                  skillId: reuse.id,
                  position: position++,
                });
                continue;
              }
            }
            const saved = await saveSkill(tx, a, row.name, {
              kind: "files",
              files: item.files,
              base,
              createOnly: !member,
              message: (member ? "Update" : "Import") + " from " + archive.repo,
            });
            const [stored] = await tx
              .update(skill)
              .set({
                originUrl: item.url,
                originSha: archive.sha,
                originVersion: saved.version,
              })
              .where(
                and(
                  eq(skill.workspaceId, a.workspaceId),
                  eq(skill.name, row.name),
                ),
              )
              .returning({ id: skill.id });
            if (!member)
              await tx.insert(stackSkill).values({
                stackId: p.id,
                skillId: stored.id,
                position: position++,
              });
            skipped.push(...item.skipped);
          }
          const urls = new Set(archive.skills.map((s) => s.url));
          for (const member of members) {
            if (
              !member.visible ||
              !member.url ||
              !(
                member.url === archive.url ||
                member.url.startsWith(archive.url + "/")
              ) ||
              urls.has(member.url)
            )
              continue;
            const row = { name: member.name, description: member.description };
            removed.push(row);
            if (select("remove", row))
              await tx
                .delete(stackSkill)
                .where(
                  and(
                    eq(stackSkill.stackId, p.id),
                    eq(stackSkill.skillId, member.id),
                  ),
                );
          }
          const version = archive.plugin?.version;
          if (preview)
            return c.json({
              sha: archive.sha,
              version,
              differs: !!(added.length + changed.length + removed.length),
              added,
              changed,
              removed,
              unchanged,
            });
          for (const names of Object.values(requests))
            for (const missing of names)
              skipped.push(missing + ": No longer available.");
          if (!remaining)
            await tx
              .update(stack)
              .set({ originSha: archive.sha, originVersion: version ?? null })
              .where(eq(stack.id, p.id));
          return c.json({ ...(await stackDetail(tx, a, p)), skipped });
        });
      },
    );
  async function stackDetail(
    tx: Db,
    a: Access,
    p: Awaited<ReturnType<typeof skillPermission>>,
  ) {
    const [{ row, ...status }] = await tx
      .select({ row: stack, creator: user.name, ...stackStatus(a) })
      .from(stack)
      .leftJoin(user, eq(user.id, stack.createdBy))
      .where(eq(stack.id, p.id));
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
      ...status,
      name: row.name,
      description: row.description,
      connection: row.repoId
        ? {
            id: row.repoId,
            syncedAt: row.syncedAt,
            problems: readSyncReport(row.problems).problems,
          }
        : undefined,
      origin: row.originUrl
        ? {
            url: row.originUrl,
            repo: githubLink(row.originUrl).repo,
            folder: githubLink(row.originUrl).folder,
            sha: row.originSha,
            version: row.originVersion ?? undefined,
          }
        : undefined,
      level: p.level,
      canDelete: p.canDelete,
      skills: names.flatMap((s) => summaries.get(s.name) ?? []),
    };
  }
  app.put("/api/stacks/:name/state", async (c) => {
    const a = c.get("access"),
      { on } = await body(c, z.object({ on: z.boolean() }));
    return db.transaction(async (tx) => {
      await lockWorkspace(tx, a.workspaceId);
      const p = await skillPermission(tx, a, c.req.param("name"), stack);
      await tx
        .insert(stackState)
        .values({ stackId: p.id, userId: a.userId, on })
        .onConflictDoUpdate({
          target: [stackState.stackId, stackState.userId],
          set: { on },
        });
      return c.json({ on, isNew: false });
    });
  });
  app.on(["GET", "PUT", "DELETE"], "/api/stacks/:name", async (c) => {
    const a = c.get("access");
    const result = await db.transaction(async (tx) => {
      await lockWorkspace(tx, a.workspaceId);
      const p = await skillPermission(tx, a, c.req.param("name"), stack);
      const where = eq(stack.id, p.id);
      if (c.req.method === "GET")
        await tx
          .insert(stackState)
          .values({ stackId: p.id, userId: a.userId })
          .onConflictDoNothing();
      if (
        c.req.method !== "GET" &&
        (await tx.select({ repoId: stack.repoId }).from(stack).where(where))[0]
          ?.repoId
      )
        throw new SkillError(403, "Edited in GitHub.");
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
      return stackDetail(tx, a, p);
    });
    return result ? c.json(result) : c.body(null, 204);
  });
  return app;
}
