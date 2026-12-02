import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { tarEntries, isSkillText } from "./uploads.js";
import { SkillError, skillMetadata, validate } from "./skills.js";
import { groupSkills } from "./github-sync.js";

export function githubLink(input: string) {
  const match =
    /^(?:((?:https:\/\/)?github\.com\/))?([a-zA-Z0-9-]+\/[\w.-]+)(?:\/(tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?\/?$/.exec(
      input.trim(),
    );
  const invalid = () =>
    new SkillError(400, "Paste a link to a GitHub repo or folder.");
  if (!match || (match[3] && !match[1])) throw invalid();
  if (match[5]?.includes("//")) throw invalid();
  let parts: string[];
  try {
    parts = [
      match[4] ?? "HEAD",
      ...(match[5]?.replace(/\/$/, "").split("/").filter(Boolean) ?? []),
    ].map(decodeURIComponent);
  } catch {
    throw invalid();
  }
  if (
    [...match[2].split("/"), ...parts].some(
      (p) =>
        !p ||
        p === "." ||
        p === ".." ||
        p.includes("/") ||
        p.includes("\\") ||
        Array.from(p).some((c) => c.charCodeAt(0) < 32),
    )
  )
    throw invalid();
  const ref = parts.shift()!;
  if (match[3] === "blob" && parts.pop() !== "SKILL.md") throw invalid();
  return { repo: match[2], ref, folder: parts.join("/") };
}
type Entry = { path: string; type: string; data: Buffer };

function paths(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter(
      (p): p is string =>
        typeof p === "string" &&
        !!p &&
        !/^(?:\/|[a-z]+:)/i.test(p) &&
        !p.includes("\\") &&
        !p.split("/").includes(".."),
    )
    .map((p) =>
      p
        .split("/")
        .filter((segment) => segment && segment !== ".")
        .join("/"),
    );
}
const join = (...parts: string[]) => parts.filter(Boolean).join("/");
const inside = (path: string, root: string) =>
  !root || path === root || path.startsWith(root + "/");
const string = (value: unknown) =>
  typeof value === "string" ? value : undefined;

function archiveShape(
  entries: Entry[],
  folder: string,
  link: (folder: string) => string,
) {
  const files = new Map(entries.map((e) => [e.path, e.data]));
  function manifests(root: string, filename: string) {
    return [
      ".claude-plugin",
      ".cursor-plugin",
      ".codex-plugin",
      "",
      ...(filename === "marketplace.json" ? [".agents/plugins"] : []),
    ].flatMap((dir) => {
      const data = files.get(join(root, dir, filename));
      if (!data) return [];
      try {
        const value = JSON.parse(data.toString());
        return value && typeof value === "object" && !Array.isArray(value)
          ? [value as Record<string, unknown>]
          : [];
      } catch {
        return [];
      }
    });
  }
  function pluginAt(root: string) {
    const options = manifests(root, "plugin.json");
    return options.find((m) => paths(m.skills).length) ?? options[0];
  }
  const docs = entries.filter(
    (e) =>
      e.path.split("/").at(-1) === "SKILL.md" &&
      !e.path.split("/").some((s) => s === ".git" || s === "node_modules"),
  );
  function roots(
    root: string,
    manifest: Record<string, unknown>,
    field: string,
  ) {
    const declared = paths(manifest[field]);
    return (declared.length ? declared : [field]).map((p) => join(root, p));
  }
  if (docs.some((e) => e.path === join(folder, "SKILL.md"))) {
    const nested = new Set(
      docs.map((e) => e.path.split("/").slice(0, -1).join("/")),
    );
    nested.delete(folder);
    return {
      entries: entries.filter((e) => {
        const parents = e.path.split("/");
        parents.pop();
        while (parents.length) {
          if (nested.has(parents.join("/"))) return false;
          parents.pop();
        }
        return true;
      }),
    };
  }
  const manifest = pluginAt(folder);
  if (manifest) {
    const included = roots(folder, manifest, "skills");
    const selected = (e: Entry) =>
      included.some((root) => inside(e.path, root));
    const leftOut: Record<string, number> = {};
    for (const field of ["agents", "rules", "hooks", "commands"]) {
      const directories = roots(folder, manifest, field);
      const count = entries.filter((e) =>
        directories.some((dir) =>
          field === "hooks"
            ? inside(e.path, dir)
            : e.path === dir ||
              e.path.split("/").slice(0, -1).join("/") === dir,
        ),
      ).length;
      if (count) leftOut[field] = field === "hooks" ? 1 : count;
    }
    const outside = docs.filter((e) => !selected(e)).length;
    if (outside) leftOut.skills = outside;
    return {
      entries: entries.filter(selected),
      plugin: {
        name: string(manifest.name),
        description: string(manifest.description),
        version: string(manifest.version),
      },
      leftOut,
    };
  }
  const markets = manifests(folder, "marketplace.json").filter((m) =>
    Array.isArray(m.plugins),
  );
  if (markets.length) {
    const seen = new Set<string>();
    const plugins = markets.flatMap((market) => {
      const base = paths(
        (market.metadata as { pluginRoot?: unknown } | null)?.pluginRoot ?? ".",
      )[0];
      return (Array.isArray(market.plugins) ? market.plugins : []).flatMap(
        (item) => {
          if (!item || typeof item.name !== "string" || seen.has(item.name))
            return [];
          seen.add(item.name);
          const path = paths(
            typeof item.source === "string"
              ? item.source
              : item.source?.source === "local" ||
                  (item.source?.source === undefined &&
                    !item.source?.url &&
                    !item.source?.repo)
                ? item.source?.path
                : undefined,
          )[0];
          const root = join(folder, base ?? "", path ?? "");
          const local =
            base !== undefined && path !== undefined && root !== folder;
          const manifest = local ? pluginAt(root) : undefined;
          const included = manifest ? roots(root, manifest, "skills") : [root];
          const skillCount = local
            ? docs.filter((e) => included.some((r) => inside(e.path, r))).length
            : 0;
          if (local && !skillCount) return [];
          return [
            {
              name: item.name as string,
              description:
                string(item.description) ?? string(manifest?.description) ?? "",
              folder: local ? root : "",
              skillCount,
              url: local ? link(root) : "",
              reason: local ? undefined : "In another repo",
            },
          ];
        },
      );
    });
    if (!plugins.length)
      throw new SkillError(400, "No plugins with skills found.");
    return { entries: [], plugins };
  }
  return { entries };
}
export async function publicArchive(url: string, fetcher: typeof fetch) {
  const { repo, ref, folder } = githubLink(url);
  const response = await fetcher(
    "https://codeload.github.com/" +
      repo +
      "/tar.gz/" +
      encodeURIComponent(ref),
    { redirect: "error" },
  );
  if (response.status === 404)
    throw new SkillError(
      404,
      "Could not find that repo or branch. It must be public.",
    );
  if (!response.ok || !response.body)
    throw new SkillError(400, "Could not download that repo.");
  const reader = response.body.getReader(),
    chunks: Buffer[] = [];
  async function* compressed() {
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        size += value.length;
        if (size > 25 * 1048576)
          throw new SkillError(413, "Keep the download within 25 MB.");
        yield value;
      }
    } finally {
      await reader.cancel();
    }
  }
  try {
    await pipeline(compressed(), createGunzip(), async (stream) => {
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > 100 * 1048576)
          throw new SkillError(413, "Keep the unpacked archive within 100 MB.");
        chunks.push(chunk);
      }
    });
  } catch (e) {
    if (e instanceof SkillError) throw e;
    throw new SkillError(400, "Invalid repo archive.");
  }
  const tar = Buffer.concat(chunks);
  let sha = "";
  const entries: Entry[] = [];
  for (const { path, data } of tarEntries(tar, (global) => {
    sha ||= /\d+ comment=([a-f0-9]{40})\n/.exec(global.toString())?.[1] ?? "";
  })) {
    const segments = path.split("/");
    if (segments.some((p) => !p || p === "." || p === ".." || p.includes("\\")))
      throw new SkillError(400, "Invalid repo archive path.");
    segments.shift();
    const relative = segments.join("/");
    if (!folder || relative.startsWith(folder + "/"))
      entries.push({ path: relative, type: "blob", data });
  }
  if (!sha) throw new SkillError(400, "Missing repo commit.");
  const link = (path: string) =>
    "https://github.com/" +
    repo +
    "/tree/" +
    join(ref, path).split("/").map(encodeURIComponent).join("/");
  const { entries: selected, ...shape } = archiveShape(entries, folder, link);
  const skills = Array.from(groupSkills(selected), ([folder, blobs]) => {
    const files: { path: string; content: string }[] = [],
      skipped: string[] = [];
    let name = folder.split("/").pop() || repo.split("/")[1],
      description = "",
      reason: string | undefined;
    try {
      if (blobs.length > 400)
        throw new SkillError(400, "Use at most 400 candidate files.");
      for (const blob of blobs) {
        if (blob.data.length > 1048576 || !isSkillText(blob.data)) {
          if (
            blob.data.length > 1048576 &&
            blob.path === join(folder, "SKILL.md")
          )
            throw new SkillError(400, "Keep each file within 1 MB.");
          skipped.push(
            blob.path +
              (blob.data.length > 1048576 ? " exceeds 1 MB." : " is not text."),
          );
          continue;
        }
        files.push({
          path: blob.path.slice(folder ? folder.length + 1 : 0),
          content: blob.data.toString(),
        });
      }
      ({ name, description } = skillMetadata(files));
      validate(name, files);
    } catch (e) {
      if (!(e instanceof SkillError)) throw e;
      reason = e.message;
    }
    return {
      folder,
      name,
      description,
      files,
      skipped,
      reason,
      reasonCode: !reason
        ? undefined
        : /^Use at most .*files/.test(reason)
          ? "tooManyFiles"
          : /within .* (MB|KB)/.test(reason)
            ? "tooLarge"
            : "invalid",
      url: link(folder),
    };
  });
  return { url: link(folder), repo, ref, sha, skills, folder, ...shape };
}
