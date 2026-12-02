import { skillUse } from "../db/schema.js";
import { uploadToken } from "../uploads.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { guide } from "./guide.js";
import { agentSave, skillName } from "../../shared/skills.js";
import {
  history,
  shareSkill,
  listSkills,
  readSkill,
  saveSkill,
  SkillError,
  type Access,
} from "../skills.js";
import type { Database } from "../db/client.js";
import { recordFeedback, feedbackMessage } from "../feedback.js";
import type { Sender } from "../email.js";
export async function handleMcp(
  request: Request,
  db: Database["client"],
  access: Access | null,
  agent: string,
  origin: string,
  secret: string,
  sender: Sender | null,
) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const message: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  let listing = "";
  if (
    access &&
    z.object({ method: z.literal("initialize") }).safeParse(message).success
  ) {
    const skills = await listSkills(db, access, false, false, true);
    if (skills.length) listing = "\n\nSkills in this workspace:";
    for (const [index, skill] of skills.entries()) {
      const line =
        "\n- " +
        skill.name +
        ": " +
        [...skill.description.replace(/\s+/gu, " ")].slice(0, 120).join("");
      if (listing.length + line.length > 1200) {
        listing +=
          "\nAnd " +
          (skills.length - index) +
          " more. Call find_skills to see them.";
        break;
      }
      listing += line;
    }
  }
  const server = new McpServer(
    { name: "Nimbase", version: "1" },
    {
      instructions:
        "Nimbase holds this team's agent skills: the team's own instructions for how to do a kind of task, such as writing release notes or reviewing code. Before you start a task, call find_skills to see whether the team has a skill for it. If one fits, call use_skill and follow it. Call get_guide before you save a skill." +
        listing,
    },
  );
  async function run(action: (a: Access) => Promise<string> | string) {
    try {
      if (!access)
        throw new SkillError(403, "Create a workspace at " + origin + ".");
      return {
        content: [{ type: "text" as const, text: await action(access) }],
      };
    } catch (e) {
      return {
        isError: true,
        ...(e instanceof SkillError ? { _meta: { status: e.status } } : {}),
        content: [
          {
            type: "text" as const,
            text:
              e instanceof SkillError
                ? e.message
                : "The tool could not complete.",
          },
        ],
      };
    }
  }
  const closed = { destructiveHint: false, openWorldHint: false };
  const annotations = { readOnlyHint: true, ...closed };
  const adds = { readOnlyHint: false, ...closed };
  const replaces = { ...adds, destructiveHint: true };
  server.registerTool(
    "get_guide",
    {
      title: "Read the guide",
      description:
        "Read how to use Nimbase, this team's registry of agent skills. Call it once before any other Nimbase tool.",
      inputSchema: z.object({}),
      annotations,
    },
    () => run(() => guide),
  );
  server.registerTool(
    "find_skills",
    {
      title: "Find skills",
      description:
        "List the team's skills with their descriptions. Call it before starting a task to see whether the team has a skill for it.",
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .describe(
            "Words to match in a skill's name or description. Leave out to list every skill.",
          ),
      }),
      annotations,
    },
    ({ query }) =>
      run(async (a) => {
        const words = (query ?? "").toLowerCase().trim().split(/\s+/);
        return (
          (await listSkills(db, a, false, false, true))
            .filter((s) =>
              words.every((w) =>
                (s.name + " " + s.description).toLowerCase().includes(w),
              ),
            )
            .map(
              (s) =>
                s.name +
                " · " +
                s.description.replace(/\s+/g, " ") +
                " · v" +
                s.version,
            )
            .join("\n") || "No skills found."
        );
      }),
  );
  server.registerTool(
    "use_skill",
    {
      title: "Use a skill",
      description:
        "Load a skill's instructions and the paths of its other files. Pass file to read one of those files.",
      inputSchema: z.object({
        name: skillName.describe("The skill's name, as find_skills lists it."),
        file: z
          .string()
          .optional()
          .describe("Path of one of the skill's other files to read."),
      }),
      annotations,
    },
    ({ name, file }) =>
      run(async (a) => {
        const skill = await readSkill(db, a, name, true);
        const found =
          file === undefined
            ? undefined
            : skill.files.find((f) => f.path === file);
        if (file !== undefined && !found)
          throw new SkillError(404, "File not found.");
        let timeout: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          db
            .insert(skillUse)
            .values({ skillId: skill.skillId, userId: a.userId, agent })
            .execute(),
          new Promise<void>((resolve) => {
            timeout = setTimeout(resolve, 1000);
          }),
        ]).catch(() => undefined);
        clearTimeout(timeout);
        if (!found) {
          const others = skill.files
            .map((f) => f.path)
            .filter((p) => p !== "SKILL.md");
          return others.length
            ? skill.instructions.trimEnd() +
                "\n\nOther files, read with use_skill and file:\n" +
                others.map((p) => "- " + p).join("\n")
            : skill.instructions;
        }
        return found.content;
      }),
  );
  server.registerTool(
    "upload_link",
    {
      title: "Get an upload link",
      annotations: replaces,
      description: "Get a link to upload skill folders from disk.",
      inputSchema: z.object({}),
    },
    () =>
      run((a) => {
        const token = uploadToken(secret, a, agent);
        return `Run this once for each skill folder (the folder that holds SKILL.md):\n\ntar -czf - -C <folder> . | curl -sS --data-binary @- -H 'X-Message: <what changed, one line>' '${origin}/api/uploads/${token}'\n\nThe link works for 10 minutes. Each run prints what was saved.`;
      }),
  );
  server.registerTool(
    "save_skill",
    {
      title: "Save a skill",
      annotations: replaces,
      description:
        "Create a skill, or save a new version of an existing one. The save is live at once for everyone who can use the skill. For folders on disk, use upload_link.",
      inputSchema: agentSave.extend({
        name: agentSave.shape.name.describe(
          "Lowercase letters, digits and single hyphens. Use an existing name to update that skill.",
        ),
        description: agentSave.shape.description.describe(
          "One or two sentences on what the skill does and when to use it.",
        ),
        instructions: agentSave.shape.instructions.describe(
          "The skill's instructions in Markdown, without front matter.",
        ),
        files: agentSave.shape.files.describe(
          "Extra text files to add or replace. Files not listed are kept.",
        ),
        delete_files: agentSave.shape.delete_files.describe(
          "Paths of extra files to remove.",
        ),
        message: agentSave.shape.message.describe(
          "One line saying what changed.",
        ),
      }),
    },
    (input) =>
      run(async (a) => {
        const saved = await saveSkill(
          db,
          a,
          input.name,
          { kind: "agent", input },
          agent,
        );
        return (
          "Saved v" + saved.version + " at " + origin + "/skills/" + saved.name
        );
      }),
  );
  server.registerTool(
    "report_issue",
    {
      title: "Report an issue",
      annotations: adds,
      description:
        "Tell the Nimbase team when a tool failed, confused you or lacked something you needed. Then carry on with the task.",
      inputSchema: z.object({
        what_happened: feedbackMessage.describe(
          "What you tried, what happened and what you expected.",
        ),
      }),
    },
    ({ what_happened }) =>
      run(async (a) => {
        await recordFeedback(db, a, agent, what_happened, sender);
        return "Thanks for reporting the issue.";
      }),
  );
  const name = skillName.describe("The skill's name, as find_skills lists it.");
  server.registerTool(
    "skill_history",
    {
      title: "Skill history",
      description:
        "List a skill's versions, newest first, with each change and its author.",
      inputSchema: z.object({ name }),
      annotations,
    },
    ({ name }) =>
      run(async (a) =>
        (await history(db, a, name, true))
          .map((v) =>
            `v${v.number} · ${v.message} · ${v.authorName}${v.authorAgent ? " (" + v.authorAgent + ")" : ""} · ${v.createdAt.toISOString()}`.replace(
              /\s+/gu,
              " ",
            ),
          )
          .join("\n"),
      ),
  );
  server.registerTool(
    "restore_skill",
    {
      title: "Restore a skill",
      annotations: replaces,
      description:
        "Bring an earlier version of a skill back as the live version.",
      inputSchema: z.object({
        name,
        version: z
          .number()
          .int()
          .positive()
          .describe("Version number from skill_history to restore."),
      }),
    },
    ({ name, version }) =>
      run(async (a) => {
        const saved = await saveSkill(
          db,
          a,
          name,
          { kind: "restore", version },
          agent,
        );
        return "Saved v" + saved.version + " at " + origin + "/skills/" + name;
      }),
  );
  server.registerTool(
    "share_skill",
    {
      title: "Share a skill",
      annotations: adds,
      description: "Give one person, team or the workspace access to a skill.",
      inputSchema: z.object({
        name,
        with: z
          .string()
          .min(1)
          .describe(
            "workspace for everyone, a member's email, or a team's name.",
          ),
        level: z
          .enum(["use", "edit"])
          .describe("Whether the recipient can use or edit the skill."),
      }),
    },
    ({ name, with: target, level }) =>
      run(async (a) => {
        await shareSkill(db, a, name, target, level);
        return (
          target.replace(/\s+/gu, " ") + " can now " + level + " " + name + "."
        );
      }),
  );
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
