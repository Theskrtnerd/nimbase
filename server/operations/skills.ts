import { editableStack, saveIntoStack } from "../stacks.js";
import { skill, stack as stackTable, skillUse } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { sharing, skillLine } from "./display.js";
import { operation } from "./define.js";
import { uploadToken } from "../uploads.js";
import { z } from "zod";
import { agentSave, skillName } from "../../shared/skills.js";
import {
  historyVersion,
  header,
  skillMetadata,
  skillPermission,
  stackStatus,
  skillSummaries,
  history,
  shareSkill,
  listSkills,
  readSkill,
  saveSkill,
  SkillError,
} from "../skills.js";
const name = skillName.describe("The skill's name, as find_skills lists it.");
export const skillOperations = [
  operation({
    name: "find_skills",
    effect: "read",
    title: "Find skills",
    description:
      "List the team's skills with their descriptions. Call it before starting a task to see whether the team has a skill for it.",
    input: z.object({
      stack: skillName.optional().describe("List the skills in this stack."),
      query: z
        .string()
        .optional()
        .describe(
          "Words to match in a skill's name or description. Leave out to list every skill.",
        ),
    }),

    run: async ({ access: a, db }, { query, stack }) => {
      const words = (query ?? "").toLowerCase().trim().split(/\s+/);
      let off = false;
      if (stack) {
        const p = await skillPermission(db, a, stack, stackTable).catch((e) => {
          if (e instanceof SkillError && e.status === 404)
            throw new SkillError(
              404,
              "Stack not found. Call list_stacks to see your stacks.",
            );
          throw e;
        });
        const [state] = await db
          .select({ on: stackStatus(a).on })
          .from(stackTable)
          .where(eq(stackTable.id, p.id));
        off = !state.on;
      }
      const rows = (await listSkills(db, a, false)).filter(
        (s) =>
          (!stack || s.stacks?.includes(stack)) &&
          words.every((w) =>
            (s.name + " " + s.description).toLowerCase().includes(w),
          ),
      );
      const lines = rows.filter((s) => stack || s.reachesAgents).map(skillLine);
      if (off)
        lines.unshift(
          stack +
            " is off for you, so your agents do not get these skills. Turn it on with set_stack_on.",
        );
      const hidden = rows.filter((s) => s.offStack);
      if (!stack && hidden.length) {
        if (lines.length) lines.push("");
        lines.push(
          "Not listed: " +
            hidden.length +
            (hidden.length === 1 ? " skill" : " skills") +
            " in stacks that are off for you (" +
            [...new Set(hidden.flatMap((s) => s.stacks ?? []))]
              .sort()
              .join(", ") +
            "). Turn one on with set_stack_on.",
        );
      }
      return lines.join("\n") || "No skills found.";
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
    name: "get_skill",
    title: "Read a skill",
    effect: "read",
    description:
      "Inspect a skill before editing it. Read its instructions or one file without recording a use.",
    input: z.object({
      name,
      version: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("The version to inspect."),
      file: z.string().optional().describe("Path of a file to read."),
    }),
    run: ({ db, access: a }, { name, version, file }) =>
      db.transaction(
        async (tx) => {
          const current = await readSkill(tx, a, name);
          const files = version
            ? (await historyVersion(tx, current.skillId, version)).files
            : current.files;
          if (file !== undefined) {
            const entry = files.find((f) => f.path === file);
            if (!entry) throw new SkillError(404, "File not found.");
            return entry.content;
          }
          const [summaryRow] = await skillSummaries(tx, a, false, false, [
            name,
          ]);
          const stacks = summaryRow.stacks;
          const lines = [
            name +
              " · v" +
              (version ? version + " of " + current.version : current.version) +
              " · you can " +
              current.access,
            "Description: " + skillMetadata(files).description,
          ];
          if (stacks?.length) lines.push("Stacks: " + stacks.join(", "));
          lines.push(
            ...(await sharing(tx, skill, current.skillId, current.access)),
          );
          const source = summaryRow.source;
          if (source)
            lines.push(
              "Source: GitHub repo " + source.fullName + ", edited in GitHub",
            );
          else if (current.origin)
            lines.push(
              "Source: Imported from " +
                current.origin.url +
                " at " +
                current.origin.sha,
            );
          if (current.offStack)
            lines.push(
              "Agents do not get this skill: turn on " +
                current.offStack +
                " with set_stack_on.",
            );
          const others = files.filter((f) => f.path !== "SKILL.md");
          const instructions = files
            .find((f) => f.path === "SKILL.md")!
            .content.replace(header, "");
          lines.push("", others.length ? instructions.trimEnd() : instructions);
          if (others.length)
            lines.push(
              "",
              "Other files, read with get_skill and file:",
              ...others.map((f) => "- " + f.path),
            );
          return lines.join("\n");
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
  }),
  operation({
    name: "save_skill",
    effect: "replace",
    title: "Save a skill",
    description:
      "Create a skill, or save a new version of an existing one. The save is live at once for everyone who can use the skill. For folders on disk, use upload_link.",
    input: agentSave.extend({
      stack: skillName.optional().describe("The stack to add this skill to."),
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
      const { saved, added } = await saveIntoStack(
        db,
        a,
        input.name,
        input.stack,
        (tx) => saveSkill(tx, a, input.name, { kind: "agent", input }, agent),
      );
      return (
        "Saved v" +
        saved.version +
        " at " +
        origin +
        "/skills/" +
        saved.name +
        (added ? " and added to " + input.stack + "." : "")
      );
    },
  }),
  operation({
    name: "upload_link",
    effect: "replace",
    title: "Get an upload link",
    description: "Get a link to upload skill folders from disk.",
    input: z.object({
      stack: skillName
        .optional()
        .describe("The stack to receive each uploaded folder."),
    }),
    run: async ({ db, access: a, agent, origin, secret }, { stack }) => {
      if (stack) await editableStack(db, a, stack);
      const token = uploadToken(secret, a, agent, stack);
      return `Run this once for each skill folder (the folder that holds SKILL.md):\n\ntar -czf - -C <folder> . | curl -sS --data-binary @- -H 'X-Message: <what changed, one line>' '${origin}/api/uploads/${token}'\n\nThe link works for 10 minutes. Each run prints what was saved.`;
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
