import { gzipTar } from "../tests/tar.js";
export function cannedGithub() {
  let repo:
    | { name: string; sha: string; files: Record<string, string>; ref: string }
    | undefined;
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (
      repo &&
      url.href ===
        "https://codeload.github.com/" +
          repo.name +
          "/tar.gz/" +
          encodeURIComponent(repo.ref)
    ) {
      return new Response(
        gzipTar([
          ["pax", "52 comment=" + repo.sha + "\n", "g"],
          ...Object.entries(repo.files).map(
            ([path, data]): [string, string] => ["archive/" + path, data],
          ),
        ]),
      );
    }
    if (
      repo &&
      url.origin === "https://api.github.com" &&
      url.pathname === "/repos/" + repo.name + "/commits" &&
      url.searchParams.get("sha") === repo.ref &&
      url.searchParams.get("per_page") === "1"
    )
      return Response.json([
        {
          sha: repo.sha,
          commit: {
            tree: { sha: repo.sha },
            message: "Update skills",
            author: { name: "Isla Fenwick" },
          },
        },
      ]);
    return new Response(null, { status: 404 });
  };
  return {
    fetcher,
    set(
      name: string,
      sha: string,
      files: Record<string, string>,
      ref = "HEAD",
    ) {
      repo = { name, sha, files, ref };
    },
  };
}
export const repository = "brackenmoor-example/fernworks-kit";
export const repoUrl = "https://github.com/" + repository;
export const releaseSkill = "fern-release",
  testSkill = "fern-tests",
  jiraSkill = "fern-tickets";
export const localLine = "Record the team signoff.";
export const upstreamLine = "Verify the signed artifact.";
export function pluginFiles(revision = 1, includeJira = true) {
  const files: Record<string, string> = {
    ".claude-plugin/plugin.json": JSON.stringify({ name: "fernworks-kit" }),
    "hooks/hooks.json": "{}",
    "commands/report.md": "Report the status.",
  };
  for (const [name, body] of [
    [
      releaseSkill,
      (revision === 1 ? "Verify the artifact." : upstreamLine) +
        "\nRun make ship.\nCheck the deployment.",
    ],
    [
      testSkill,
      revision === 1 ? "Write tests." : "Write tests for boundary cases.",
    ],
    ...(includeJira ? [[jiraSkill, "Sync Jira tickets."]] : []),
  ])
    files["skills/" + name + "/SKILL.md"] =
      "---\nname: " +
      name +
      "\ndescription: Procedure for " +
      name +
      "\n---\n" +
      body +
      "\n";
  return files;
}
