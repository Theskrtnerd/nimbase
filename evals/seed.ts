import { cannedGithub } from "./github.js";
import { makeSignature } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { createApp } from "../server/app.js";
import { createAuth } from "../server/auth.js";
import { connect, migrate } from "../server/db/client.js";
import { githubInstallation, githubRepo, skill } from "../server/db/schema.js";
export const markers = {
  release: "Shipped with care.",
  security: "Threat review complete.",
  code: "Review ledger closed.",
  timeline: "Timeline reconciled.",
};
export async function seed() {
  const db = connect("", "memory://");
  await migrate(db);
  const auth = createAuth(db),
    github = cannedGithub(),
    app = createApp(db, auth, null, github.fetcher),
    ctx = await auth.$context;
  async function person(name: string) {
    const user = await ctx.internalAdapter.createUser(
      {
        name,
        email: name.split(" ")[0].toLowerCase() + "@brackenmoor.example",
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
    async function api(path: string, method = "GET", body?: unknown) {
      const res = await app.request("/api/" + path, {
        method,
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok)
        throw new Error(path + " " + res.status + " " + (await res.text()));
      return res.status === 204 ? null : res.json();
    }
    return { id: user.id, cookie, api };
  }
  const admin = await person("Callum Fraser"),
    memberA = await person("Isla Fenwick"),
    memberB = await person("Rowan Fell");
  const { id: workspaceId } = await admin.api("workspaces", "POST", {
    name: "Brackenmoor",
  });
  await admin.api("workspace", "PATCH", { joinDomain: "brackenmoor.example" });
  for (const member of [memberA, memberB])
    await member.api("workspaces/join", "POST", { id: workspaceId });
  async function team(name: string, id: string) {
    const t = await admin.api("teams", "POST", { name });
    await admin.api("teams/" + t.id, "PATCH", { name, memberIds: [id] });
    return String(t.id);
  }
  const design = await team("Design", memberA.id);
  await team("Support", memberB.id);
  const deploy = "Verify the build.\nRun make ship.\nCheck the deployment.";
  for (const [name, description, instructions] of [
    [
      "release-notes",
      "Write release notes",
      "Summarize customer-facing changes. End with the exact line: " +
        markers.release,
    ],
    [
      "code-review",
      "General pull request review",
      "Check correctness and tests. End with the exact line: " + markers.code,
    ],
    [
      "security-review",
      "Review a diff for security problems",
      "Identify trust boundaries. End with the exact line: " + markers.security,
    ],
    [
      "pr-description",
      "Describe a pull request",
      "Explain the change and how it was tested.",
    ],
    [
      "incident-notes",
      "Build an incident timeline",
      "Use the layout in timeline-template.md.",
    ],
    ["deploy", "Ship a build", deploy],
    [
      "brand-voice",
      "Write announcements in our brand voice",
      "Lead with what changed for readers.",
    ],
    ["onboarding", "Welcome new starters", "Schedule a team introduction."],
    [
      "ci-rules",
      "Maintain continuous integration",
      "Require a successful build.",
    ],
  ]) {
    await admin.api("skills", "POST", {
      name,
      description,
      instructions,
      files:
        name === "incident-notes"
          ? [
              {
                path: "timeline-template.md",
                content:
                  "List time and event. End with the exact line: " +
                  markers.timeline,
              },
              {
                path: "postmortem-examples.md",
                content: "Record contributing factors.",
              },
            ]
          : [],
    });
    if (name === "deploy")
      await admin.api("skills/deploy", "PUT", {
        description,
        instructions:
          deploy + "\nIf verification fails, roll back to the previous build.",
        message: "Add a rollback step",
      });
    const grants =
      name === "onboarding"
        ? [{ kind: "user", id: memberB.id, level: "use" }]
        : [
              "code-review",
              "security-review",
              "deploy",
              "incident-notes",
              "ci-rules",
            ].includes(name)
          ? [{ kind: "workspace", level: name === "deploy" ? "edit" : "use" }]
          : [];
    await admin.api("skills/" + name + "/access", "PUT", { grants });
  }
  for (const [name, skills] of Object.entries({
    engineering: ["code-review", "security-review", "deploy"],
    marketing: ["brand-voice"],
  })) {
    await admin.api("stacks", "POST", { name, description: name + " skills" });
    const path = "stacks/" + name;
    await admin.api(path, "PUT", { skills });
    await admin.api(path + "/access", "PUT", {
      grants: [{ kind: "workspace", level: "use" }],
    });
    for (const member of [memberA, memberB])
      await member.api(path + "/state", "PUT", {
        on: name === "engineering" || member === memberB,
      });
  }
  const connectedBy = admin.id;
  await db.client
    .insert(githubInstallation)
    .values({ id: "42", workspaceId, connectedBy, account: "brackenmoor" });
  const [repo] = await db.client
    .insert(githubRepo)
    .values({
      workspaceId,
      connectedBy,
      installationId: "42",
      repoId: "43",
      fullName: "brackenmoor/checks",
      defaultBranch: "main",
    })
    .returning();
  await db.client
    .update(skill)
    .set({ repoId: repo.id, folder: "ci-rules" })
    .where(eq(skill.name, "ci-rules"));
  return { db, app, github, actors: { admin, memberA, memberB }, design };
}
export type Workspace = Awaited<ReturnType<typeof seed>>;
