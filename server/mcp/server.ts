import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { guide } from "./guide.js";
import { agentSave, skillName } from "../../shared/skills.js";
import {
  listSkills,
  readSkill,
  saveSkill,
  SkillError,
  type Access,
} from "../skills.js";
import type { Database } from "../db/client.js";
import { agentFeedback } from "../db/schema.js";
export async function handleMcp(
  request: Request,
  db: Database["client"],
  access: Access | null,
  agent: string,
  origin: string,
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
    const skills = await listSkills(db, access, false);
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
  const annotations = { readOnlyHint: true };
  server.registerTool(
    "get_guide",
    {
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
          (await listSkills(db, a, false))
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
        const skill = await readSkill(db, a, name);
        if (file === undefined) {
          const others = skill.files
            .map((f) => f.path)
            .filter((p) => p !== "SKILL.md");
          return others.length
            ? skill.instructions.trimEnd() +
                "\n\nOther files, read with use_skill and file:\n" +
                others.map((p) => "- " + p).join("\n")
            : skill.instructions;
        }
        const found = skill.files.find((f) => f.path === file);
        if (!found) throw new SkillError(404, "File not found.");
        return found.content;
      }),
  );
  server.registerTool(
    "save_skill",
    {
      description:
        "Create a skill, or save a new version of an existing one. The save is live at once for everyone who can use the skill.",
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
      description:
        "Tell the Nimbase team when a tool failed, confused you or lacked something you needed. Then carry on with the task.",
      inputSchema: z.object({
        what_happened: z
          .string()
          .trim()
          .min(1)
          .describe("What you tried, what happened and what you expected."),
      }),
    },
    ({ what_happened }) =>
      run(async (a) => {
        await db
          .insert(agentFeedback)
          .values({ ...a, whatHappened: what_happened, agentName: agent });
        return "Thanks for reporting the issue.";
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
