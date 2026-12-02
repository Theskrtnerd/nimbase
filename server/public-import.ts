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
  const entries = [];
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
  const skills = Array.from(groupSkills(entries), ([folder, blobs]) => {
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
      url:
        "https://github.com/" +
        repo +
        "/tree/" +
        [ref, ...folder.split("/").filter(Boolean)]
          .map(encodeURIComponent)
          .join("/"),
    };
  });
  return { repo, ref, sha, skills, folder };
}
