import { ignoredSkillFile } from "./uploads.js";
import { SkillError } from "./skills.js";
export const skillDocument = (path: string) =>
  path.split("/").at(-1) === "SKILL.md" &&
  !path.split("/").some((s) => s === "node_modules" || s === ".git");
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
export const join = (...parts: string[]) => parts.filter(Boolean).join("/");
const inside = (path: string, root: string) =>
  !root || path === root || path.startsWith(root + "/");
const string = (value: unknown) =>
  typeof value === "string" ? value : undefined;

export async function repoShape<T extends { path: string }>(
  entries: T[],
  folder: string,
  link: (folder: string) => string,
  read: (entry: T) => Buffer | Promise<Buffer>,
  selectedFolders?: Set<string>,
) {
  const files = new Map(entries.map((e) => [e.path, e]));
  async function manifests(root: string, filename: string) {
    const results: Record<string, unknown>[] = [];
    for (const dir of [
      ".claude-plugin",
      ".cursor-plugin",
      ".codex-plugin",
      "",
      ...(filename === "marketplace.json" ? [".agents/plugins"] : []),
    ]) {
      const entry = files.get(join(root, dir, filename));
      if (!entry) continue;
      const data = await read(entry);
      try {
        const value = JSON.parse(data.toString());
        if (value && typeof value === "object" && !Array.isArray(value))
          results.push(value);
      } catch {
        continue;
      }
    }
    return results;
  }
  async function pluginAt(root: string) {
    const options = await manifests(root, "plugin.json");
    return options.find((m) => paths(m.skills).length) ?? options[0];
  }
  const docs = entries.filter((e) => skillDocument(e.path));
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
      kind: "Skill" as const,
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
  const manifest = await pluginAt(folder);
  if (manifest) {
    const included = roots(folder, manifest, "skills");
    const selected = (e: T) => included.some((root) => inside(e.path, root));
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
      kind: "Plugin" as const,
      entries: entries.filter(selected),
      plugin: {
        name: string(manifest.name),
        description: string(manifest.description),
        version: string(manifest.version),
      },
      leftOut,
    };
  }
  const markets = (await manifests(folder, "marketplace.json")).filter((m) =>
    Array.isArray(m.plugins),
  );
  if (markets.length) {
    const seen = new Set<string>();
    const plugins = [];
    for (const market of markets) {
      const base = paths(
        (market.metadata as { pluginRoot?: unknown } | null)?.pluginRoot ?? ".",
      )[0];
      for (const item of Array.isArray(market.plugins) ? market.plugins : []) {
        if (!item || typeof item.name !== "string" || seen.has(item.name))
          continue;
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
        if (selectedFolders && !selectedFolders.has(root)) continue;
        const manifest = local ? await pluginAt(root) : undefined;
        const included = manifest ? roots(root, manifest, "skills") : [root];
        const skillCount = local
          ? docs.filter((e) => included.some((r) => inside(e.path, r))).length
          : 0;
        if (local && !skillCount && !selectedFolders?.has(root)) continue;
        plugins.push({
          name: item.name as string,
          description:
            string(item.description) ?? string(manifest?.description) ?? "",
          folder: local ? root : "",
          skillCount,
          url: local ? link(root) : "",
          reason: local ? undefined : "In another repo",
        });
      }
    }

    return { kind: "Marketplace" as const, entries: [], plugins };
  }
  return { kind: "Folder of skills" as const, entries };
}

export function groupSkills<T extends { path: string; type: string }>(
  tree: T[],
  included?: Set<string>,
) {
  const entries = tree.filter(
    (e) => !e.path.split("/").some((s) => s === "node_modules" || s === ".git"),
  );
  const folders = entries
    .filter((e) => e.type === "blob" && e.path.split("/").at(-1) === "SKILL.md")
    .map((e) => e.path.split("/").slice(0, -1).join("/"))
    .sort();
  if ((included?.size ?? folders.length) > 200)
    throw new SkillError(400, "Use at most 200 skill folders.");
  const grouped = new Map(folders.map((folder) => [folder, [] as T[]]));
  for (const entry of entries) {
    if (entry.type !== "blob" || ignoredSkillFile(entry.path)) continue;
    const segments = entry.path.split("/");
    segments.pop();
    while (true) {
      const files = grouped.get(segments.join("/"));
      if (files) {
        if (!included || included.has(segments.join("/"))) files.push(entry);
        break;
      }
      if (!segments.length) break;
      segments.pop();
    }
  }
  return grouped;
}
