import { skillUse } from "./db/schema.js";
import { uploadToken } from "./uploads.js";
import { z } from "zod";
import { guide } from "./mcp/guide.js";
import { agentSave, skillName } from "../shared/skills.js";
import {
  history,
  shareSkill,
  listSkills,
  readSkill,
  saveSkill,
  SkillError,
  type Access,
} from "./skills.js";
import type { Database } from "./db/client.js";
import { recordFeedback, feedbackMessage } from "./feedback.js";
import type { Sender } from "./email.js";
type Context = {
  db: Database["client"];
  access: Access;
  agent: string;
  origin: string;
  secret: string;
  sender: Sender | null;
};
type Operation<S extends z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  input: S;
  effect: "read" | "write" | "replace";
  run(context: Context, input: z.output<S>): string | Promise<string>;
};
function operation<S extends z.ZodObject>(
  entry: Operation<S>,
): Operation<z.ZodObject> {
  return entry;
}
const name = skillName.describe("The skill's name, as find_skills lists it.");
export const operations = [
  operation({
    name: "get_guide",
    effect: "read",
    title: "Read the guide",
    description:
      "Read how to use Nimbase, this team's registry of agent skills. Call it once before any other Nimbase tool.",
    input: z.object({}),

    run: () => guide,
  }),
  operation({
    name: "find_skills",
    effect: "read",
    title: "Find skills",
    description:
      "List the team's skills with their descriptions. Call it before starting a task to see whether the team has a skill for it.",
    input: z.object({
      query: z
        .string()
        .optional()
        .describe(
          "Words to match in a skill's name or description. Leave out to list every skill.",
        ),
    }),

    run: async ({ access: a, db }, { query }) => {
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
    },
  }),
  operation({
    name: "use_skill",
    effect: "read",
    title: "Use a skill",
    description:
      "Load a skill's instructions and the paths of its other files. Pass file to read one of those files.",
    input: z.object({
      name: skillName.describe("The skill's name, as find_skills lists it."),
      file: z
        .string()
        .optional()
        .describe("Path of one of the skill's other files to read."),
    }),

    run: async ({ access: a, db, agent }, { name, file }) => {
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
    },
  }),
  operation({
    name: "upload_link",
    effect: "replace",
    title: "Get an upload link",
    description: "Get a link to upload skill folders from disk.",
    input: z.object({}),
    run: async ({ access: a, agent, origin, secret }) => {
      const token = uploadToken(secret, a, agent);
      return `Run this once for each skill folder (the folder that holds SKILL.md):\n\ntar -czf - -C <folder> . | curl -sS --data-binary @- -H 'X-Message: <what changed, one line>' '${origin}/api/uploads/${token}'\n\nThe link works for 10 minutes. Each run prints what was saved.`;
    },
  }),
  operation({
    name: "save_skill",
    effect: "replace",
    title: "Save a skill",
    description:
      "Create a skill, or save a new version of an existing one. The save is live at once for everyone who can use the skill. For folders on disk, use upload_link.",
    input: agentSave.extend({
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
    run: async ({ access: a, db, agent, origin }, input) => {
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
    },
  }),
  operation({
    name: "report_issue",
    effect: "write",
    title: "Report an issue",
    description:
      "Tell the Nimbase team when a tool failed, confused you or lacked something you needed. Then carry on with the task.",
    input: z.object({
      what_happened: feedbackMessage.describe(
        "What you tried, what happened and what you expected.",
      ),
    }),
    run: async ({ access: a, db, agent, sender }, { what_happened }) => {
      await recordFeedback(db, a, agent, what_happened, sender);
      return "Thanks for reporting the issue.";
    },
  }),
  operation({
    name: "skill_history",
    effect: "read",
    title: "Skill history",
    description:
      "List a skill's versions, newest first, with each change and its author.",
    input: z.object({ name }),

    run: async ({ access: a, db }, { name }) =>
      (await history(db, a, name, true))
        .map((v) =>
          `v${v.number} · ${v.message} · ${v.authorName}${v.authorAgent ? " (" + v.authorAgent + ")" : ""} · ${v.createdAt.toISOString()}`.replace(
            /\s+/gu,
            " ",
          ),
        )
        .join("\n"),
  }),
  operation({
    name: "restore_skill",
    effect: "replace",
    title: "Restore a skill",
    description:
      "Bring an earlier version of a skill back as the live version.",
    input: z.object({
      name,
      version: z
        .number()
        .int()
        .positive()
        .describe("Version number from skill_history to restore."),
    }),
    run: async ({ access: a, db, agent, origin }, { name, version }) => {
      const saved = await saveSkill(
        db,
        a,
        name,
        { kind: "restore", version },
        agent,
      );
      return "Saved v" + saved.version + " at " + origin + "/skills/" + name;
    },
  }),
  operation({
    name: "share_skill",
    effect: "write",
    title: "Share a skill",
    description: "Give one person, team or the workspace access to a skill.",
    input: z.object({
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
    run: async ({ access: a, db }, { name, with: target, level }) => {
      await shareSkill(db, a, name, target, level);
      return (
        target.replace(/\s+/gu, " ") + " can now " + level + " " + name + "."
      );
    },
  }),
];
