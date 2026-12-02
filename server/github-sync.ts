import { and, eq, sql } from "drizzle-orm";
import { ignoredSkillFile, isSkillText } from "./uploads.js";
import { githubRepo, skill } from "./db/schema.js";
import { github } from "./github.js";
import {
  type Db,
  saveSkill,
  skillMetadata,
  SkillError,
  lockWorkspace,
} from "./skills.js";

export function groupSkills<T extends { path: string; type: string }>(
  tree: T[],
) {
  const entries = tree.filter(
    (e) => !e.path.split("/").some((s) => s === "node_modules" || s === ".git"),
  );
  const folders = entries
    .filter((e) => e.type === "blob" && e.path.split("/").at(-1) === "SKILL.md")
    .map((e) => e.path.split("/").slice(0, -1).join("/"))
    .sort();
  if (folders.length > 200)
    throw new SkillError(400, "Use at most 200 skill folders.");
  const grouped = new Map(folders.map((folder) => [folder, [] as T[]]));
  for (const entry of entries) {
    if (entry.type !== "blob" || ignoredSkillFile(entry.path)) continue;
    const segments = entry.path.split("/");
    segments.pop();
    while (true) {
      const files = grouped.get(segments.join("/"));
      if (files) {
        files.push(entry);
        break;
      }
      if (!segments.length) break;
      segments.pop();
    }
  }
  return grouped;
}
export async function disconnectRepo(tx: Db, id: string) {
  await tx
    .update(skill)
    .set({ repoId: null, folder: null, treeSha: null })
    .where(eq(skill.repoId, id));
  await tx.delete(githubRepo).where(eq(githubRepo.id, id));
}
export async function syncRepo(
  db: Db,
  client: ReturnType<typeof github>,
  id: string,
  workspaceId: string,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [repo] = await db
      .select()
      .from(githubRepo)
      .where(
        and(eq(githubRepo.id, id), eq(githubRepo.workspaceId, workspaceId)),
      );
    if (!repo) throw new SkillError(404, "Repository not found.");
    const imported: string[] = [],
      skipped: string[] = [],
      warnings: string[] = [],
      problems: { folder: string; reason: string }[] = [];
    try {
      const changes: {
        folder: string;
        files: { path: string; content: string }[];
        name: string;
        old: { id: string; name: string } | undefined;
        treeSha: string;
        commit: Awaited<ReturnType<typeof client.commit>>;
      }[] = [];
      const existing = await db
        .select({
          id: skill.id,
          name: skill.name,
          folder: skill.folder,
          treeSha: skill.treeSha,
        })
        .from(skill)
        .where(eq(skill.repoId, id));
      const token = await client.token(repo.installationId),
        full = repo.fullName;
      const { default_branch: branch } = await client.repo(full, token);
      const head = await client.commit(full, branch, "", token);
      const tree = await client.tree(full, head.commit.tree.sha, token);
      if (tree.truncated) throw new Error("This repo is too large to scan.");
      const grouped = groupSkills(tree.tree);
      const folders = [...grouped.keys()];
      const names = new Set<string>();
      for (const folder of folders) {
        const prefix = folder ? folder + "/" : "";
        const treeSha = folder
          ? tree.tree.find((e) => e.path === folder && e.type === "tree")!.sha
          : tree.sha;
        const old = existing.find((s) => s.folder === folder);
        try {
          if (old?.treeSha === treeSha && !names.has(old.name)) {
            names.add(old.name);
            continue;
          }
          const candidates = grouped.get(folder)!;
          if (candidates.length > 400)
            throw new SkillError(400, "Use at most 400 candidate files.");
          const blobs = candidates.filter((e) => {
            if ((e.size ?? 0) <= 1048576) return true;
            const warning = e.path + " exceeds 1 MB.";
            warnings.push(warning);
            skipped.push(warning);
            return false;
          });
          const files: { path: string; content: string }[] = [];
          let total = 0;
          for (let i = 0; i < blobs.length; i += 4) {
            const batch = blobs.slice(i, i + 4);
            const chunks = await Promise.all(
              batch.map((e) => client.blob(full, e.sha, token)),
            );
            for (const [j, data] of chunks.entries()) {
              const path = batch[j].path;
              if (!isSkillText(data)) {
                const warning = path + " is not text.";
                warnings.push(warning);
                skipped.push(warning);
                continue;
              }
              if (data.length > 1048576)
                throw new SkillError(400, "Keep each file within 1 MB.");
              total += data.length;
              if (total > 4194304)
                throw new SkillError(413, "Keep each version within 4 MB.");
              files.push({
                path: path.slice(prefix.length),
                content: data.toString(),
              });
              if (files.length > 200)
                throw new SkillError(400, "Use at most 200 files.");
            }
          }
          const { name } = skillMetadata(files);
          if (names.has(name))
            throw new SkillError(409, "Duplicate skill name: " + name);
          names.add(name);
          const commit = folder
            ? await client.commit(full, head.sha, folder, token)
            : head;
          changes.push({ folder, files, name, old, treeSha, commit });
        } catch (error) {
          if (!(error instanceof SkillError)) throw error;
          problems.push({ folder: folder || ".", reason: error.message });
          skipped.push((folder || ".") + ": " + error.message);
        }
      }
      const applied = await db.transaction(async (scan) => {
        await lockWorkspace(scan, workspaceId);
        const [current] = await scan
          .select()
          .from(githubRepo)
          .where(eq(githubRepo.id, id));
        if (
          !current ||
          current.lastSha !== repo.lastSha ||
          current.fullName !== repo.fullName
        )
          return false;
        for (const { folder, files, name, old, treeSha, commit } of changes) {
          try {
            await scan.transaction(async (tx) => {
              await saveSkill(
                tx,
                { userId: repo.connectedBy, workspaceId },
                name,
                {
                  kind: "files",
                  files,
                  message:
                    commit.commit.message
                      .split(/[\r\n\u2028\u2029]/)[0]
                      .slice(0, 200) || "Import skill",
                },
                null,
                undefined,
                {
                  repoId: id,
                  folder,
                  treeSha,
                  commitSha: commit.sha,
                  commitUrl:
                    "https://github.com/" + full + "/commit/" + commit.sha,
                  commitAuthor: commit.commit.author.name,
                },
              );
              if (old && old.name !== name)
                await tx
                  .delete(skill)
                  .where(and(eq(skill.id, old.id), eq(skill.folder, folder)));
            });
            imported.push(name);
          } catch (e) {
            if (!(e instanceof SkillError)) throw e;
            problems.push({ folder: folder || ".", reason: e.message });
            skipped.push((folder || ".") + ": " + e.message);
          }
        }
        for (const s of await scan
          .select()
          .from(skill)
          .where(eq(skill.repoId, id)))
          if (!folders.includes(s.folder!))
            await scan.delete(skill).where(eq(skill.id, s.id));
        await scan
          .update(githubRepo)
          .set({
            defaultBranch: branch,
            lastSha: head.sha,
            syncedAt: new Date(),
            problems: JSON.stringify({ problems, warnings }),
          })
          .where(eq(githubRepo.id, id));
        return true;
      });
      if (!applied) continue;
    } catch (error) {
      imported.length = 0;
      const warning =
        error instanceof Error ? error.message : "GitHub sync failed.";
      warnings.push(warning);
      skipped.push(warning);
      await db
        .update(githubRepo)
        .set({ problems: JSON.stringify({ problems, warnings }) })
        .where(
          and(
            eq(githubRepo.id, id),
            sql`${githubRepo.lastSha} is not distinct from ${repo.lastSha}`,
          ),
        );
    }
    return { imported, skipped };
  }
  throw new SkillError(409, "Repository changed during sync. Try again.");
}
