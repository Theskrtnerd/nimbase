import { createHash } from "node:crypto";
import { and, eq, desc } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { parse, stringify } from "yaml";
import { z } from "zod";
import * as api from "../shared/skills.js";
import {
  membership,
  skill,
  skillVersion as version,
  skillVersionFile as entry,
  blob,
  user,
} from "./db/schema.js";
type Db = PgDatabase<PgQueryResultHKT>;
type File = z.infer<typeof api.file>;
export class SkillError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}
export type Access = { userId: string; workspaceId: string };
async function access(db: Db, a: Access) {
  const [member] = await db
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.userId, a.userId),
        eq(membership.workspaceId, a.workspaceId),
      ),
    );
  if (!member) throw new SkillError(403, "Join a workspace first.");
  return eq(skill.workspaceId, a.workspaceId);
}
function document(
  name: string,
  description: string,
  instructions: string,
): File {
  return {
    path: "SKILL.md",
    content:
      "---\n" + stringify({ name, description }) + "---\n" + instructions,
  };
}
const header = /^---\r?\n([\s\S]*?)^---\r?$(?:\n|$)/m;
function validate(name: string, files: File[]) {
  if (files.length > 50) throw new SkillError(400, "Use at most 50 files.");
  const paths = new Set<string>();
  for (const { path, content } of files) {
    if (
      !path ||
      path.includes("\\") ||
      /^[A-Za-z]:/.test(path) ||
      path.split("/").some((p) => !p || p === ".." || p === ".") ||
      paths.has(path)
    )
      throw new SkillError(
        400,
        "Use distinct relative file paths without dot segments.",
      );
    paths.add(path);
    if (
      [path, content].some(
        (s) => s.includes("\0") || Buffer.from(s).toString() !== s,
      )
    )
      throw new SkillError(400, "Use UTF-8 text without null characters.");
    if (Buffer.byteLength(content) > 1024 * 1024)
      throw new SkillError(400, "Keep each file within 1 MB.");
  }

  const content = files.find((f) => f.path === "SKILL.md")?.content;
  const match = content && header.exec(content);
  if (!match || match.index !== 0)
    throw new SkillError(400, "Start SKILL.md with YAML front matter.");
  let metadata: unknown;
  try {
    metadata = parse(match[1]);
  } catch {
    throw new SkillError(400, "Fix the YAML in SKILL.md.");
  }
  const fields = api.createSkill
    .pick({ name: true, description: true })
    .parse(metadata);
  if (fields.name !== name)
    throw new SkillError(400, "Match the front matter name to the skill name.");
  return fields;
}
const columns = {
  name: skill.name,
  description: skill.description,
  version: version.number,
  message: version.message,
  createdAt: version.createdAt,
  authorName: user.name,
  authorAgent: version.authorAgent,
  id: version.id,
};
function latest(db: Db) {
  return db
    .selectDistinctOn([skill.name], columns)
    .from(skill)
    .innerJoin(version, eq(skill.id, version.skillId))
    .innerJoin(user, eq(user.id, version.authorUserId));
}
async function detail(db: Db, scope: ReturnType<typeof eq>, name: string) {
  const [row] = await latest(db)
    .where(and(scope, eq(skill.name, name)))
    .orderBy(skill.name, desc(version.number));
  if (!row) throw new SkillError(404, "Skill not found.");
  const { id, createdAt, ...rest } = row;
  const files = await db
    .select({ path: entry.path, content: blob.content })
    .from(entry)
    .innerJoin(blob, eq(blob.hash, entry.blobHash))
    .where(eq(entry.versionId, id))
    .orderBy(entry.path);
  const instructions = files
    .find((f) => f.path === "SKILL.md")!
    .content.replace(header, "");
  return { ...rest, instructions, createdAt: createdAt.toISOString(), files };
}
export async function readSkill(db: Db, a: Access, name: string) {
  return detail(db, await access(db, a), name);
}
export async function listSkills(db: Db, a: Access, mine: boolean) {
  const rows = await latest(db)
    .where(
      and(
        await access(db, a),
        mine ? eq(skill.createdBy, a.userId) : undefined,
      ),
    )
    .orderBy(skill.name, desc(version.number));
  return rows.map((row) =>
    api.summary.parse({ ...row, createdAt: row.createdAt.toISOString() }),
  );
}
type Save =
  | { kind: "agent"; input: z.infer<typeof api.agentSave> }
  | { kind: "create"; input: z.infer<typeof api.createSkill> }
  | { kind: "update"; input: z.infer<typeof api.updateSkill> }
  | { kind: "files"; files: File[]; message: string };
export async function saveSkill(
  db: Db,
  a: Access,
  name: string,
  change: Save,
  authorAgent: string | null = null,
) {
  return db.transaction(async (tx) => {
    const scope = await access(tx, a);
    let files: File[] = [];
    let skillId: string | undefined;
    let number = 1;
    let message = "Create skill";
    if (change.kind === "create" || change.kind === "agent") {
      if (change.kind === "agent") message = change.input.message;
      const input = api.createSkill.parse(change.input);
      files = [
        document(input.name, input.description, input.instructions),
        ...(input.files ?? []),
      ];
      const fields = validate(name, files);
      const [created] = await tx
        .insert(skill)
        .values({ ...fields, createdBy: a.userId, workspaceId: a.workspaceId })
        .onConflictDoNothing()
        .returning();
      if (!created && change.kind === "create")
        throw new SkillError(409, "Choose another skill name.");
      if (created) skillId = created.id;
    }
    if (!skillId) {
      const [existing] = await tx
        .select()
        .from(skill)
        .where(and(scope, eq(skill.name, name)))
        .for("update");
      if (!existing) throw new SkillError(404, "Skill not found.");
      skillId = existing.id;
      const live = await detail(tx, scope, name);
      if (change.kind === "update" || change.kind === "agent") {
        const input = api.updateSkill.parse(change.input);
        const added = change.kind === "agent" ? (change.input.files ?? []) : [];
        const replaced = new Set([
          "SKILL.md",
          ...added.map((file) => file.path),
          ...(change.kind === "agent" ? (change.input.delete_files ?? []) : []),
        ]);
        files = [
          document(name, input.description, input.instructions),
          ...live.files.filter((file) => !replaced.has(file.path)),
          ...added,
        ];
        message = input.message?.trim() || "Update SKILL.md";
      } else if (change.kind === "files") {
        files = change.files;
        message = change.message.trim();
      } else throw new SkillError(409, "Choose another skill name.");
      if (!message || /[\r\n\u2028\u2029\0]/u.test(message))
        throw new SkillError(400, "Use a one-line version message.");
      const fields = validate(name, files);
      if (
        change.kind !== "agent" &&
        files.length === live.files.length &&
        files.every((f) =>
          live.files.some(
            (old) => old.path === f.path && old.content === f.content,
          ),
        )
      )
        return live;
      await tx.update(skill).set(fields).where(eq(skill.id, skillId));
      number = live.version + 1;
    }
    const [saved] = await tx
      .insert(version)
      .values({ skillId, number, message, authorUserId: a.userId, authorAgent })
      .returning();
    const blobs = files.map(({ content }) => ({
      hash: createHash("sha256").update(content).digest("hex"),
      content,
      size: Buffer.byteLength(content),
    }));
    await tx
      .insert(blob)
      .values([...blobs].sort((a, b) => a.hash.localeCompare(b.hash)))
      .onConflictDoNothing();
    await tx.insert(entry).values(
      files.map((f, i) => ({
        path: f.path,
        versionId: saved.id,
        blobHash: blobs[i].hash,
      })),
    );
    return detail(tx, scope, name);
  });
}
