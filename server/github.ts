import { createSign, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env.js";
import { z } from "zod";
import type { Access } from "./skills.js";

export function matches(value: string, expected: string) {
  const supplied = Buffer.from(value),
    wanted = Buffer.from(expected);
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}
function stateSignature(payload: string) {
  return createHmac("sha256", env.GITHUB_APP_CLIENT_SECRET!)
    .update("github-install:" + payload)
    .digest("base64url");
}
export function installState(access: Access) {
  const payload = Buffer.from(
    JSON.stringify({
      userId: access.userId,
      workspaceId: access.workspaceId,
      expires: Date.now() + 600000,
    }),
  ).toString("base64url");
  return payload + "." + stateSignature(payload);
}
export function validState(state: string, access: Access) {
  const parts = state.split(".");
  if (parts.length !== 2 || !matches(parts[1], stateSignature(parts[0])))
    return false;
  const data = JSON.parse(Buffer.from(parts[0], "base64url").toString());
  return (
    data.expires > Date.now() &&
    data.userId === access.userId &&
    data.workspaceId === access.workspaceId
  );
}
const repo = z.object({
  id: z.number(),
  full_name: z.string(),
  default_branch: z.string(),
  private: z.boolean(),
});
const installation = z.object({
  id: z.number(),
  account: z.object({ login: z.string() }),
});
export function github(fetcher: typeof fetch) {
  async function api<T>(
    path: string,
    token: string,
    schema: z.ZodType<T>,
    method = "GET",
  ) {
    const response = await fetcher("https://api.github.com" + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2026-03-10",
      },
    });
    if (!response.ok)
      throw new Error("GitHub request failed (" + response.status + ").");
    return schema.parse(await response.json());
  }
  return {
    async authorized(code: string, id: string) {
      const response = await fetcher(
        "https://github.com/login/oauth/access_token",
        {
          method: "POST",
          headers: { Accept: "application/json" },
          body: new URLSearchParams({
            client_id: env.GITHUB_APP_CLIENT_ID!,
            client_secret: env.GITHUB_APP_CLIENT_SECRET!,
            code,
          }),
        },
      );
      if (!response.ok) return;
      const { access_token } = z
        .object({ access_token: z.string() })
        .parse(await response.json());
      for (let page = 1; ; page++) {
        const { installations, total_count } = await api(
          "/user/installations?per_page=100&page=" + page,
          access_token,
          z.object({
            installations: z.array(installation),
            total_count: z.number(),
          }),
        );
        const found = installations.find((i) => String(i.id) === id);
        if (found) return found.account.login;
        if (!installations.length || page * 100 >= total_count) return;
      }
    },
    async token(id: string) {
      const now = Math.floor(Date.now() / 1000);
      const encode = (v: unknown) =>
        Buffer.from(JSON.stringify(v)).toString("base64url");
      const payload =
        encode({ alg: "RS256", typ: "JWT" }) +
        "." +
        encode({ iss: env.GITHUB_APP_ID, iat: now - 60, exp: now + 540 });
      const jwt =
        payload +
        "." +
        createSign("RSA-SHA256")
          .update(payload)
          .sign(
            env.GITHUB_APP_PRIVATE_KEY!.replaceAll("\\n", "\n"),
            "base64url",
          );
      return (
        await api(
          "/app/installations/" + encodeURIComponent(id) + "/access_tokens",
          jwt,
          z.object({ token: z.string() }),
          "POST",
        )
      ).token;
    },
    async repos(token: string) {
      const result: z.infer<typeof repo>[] = [];
      for (let page = 1; page <= 3; page++) {
        const { repositories, total_count } = await api(
          "/installation/repositories?per_page=100&page=" + page,
          token,
          z.object({ repositories: z.array(repo), total_count: z.number() }),
        );
        result.push(...repositories);
        if (!repositories.length || result.length >= total_count) break;
      }
      return result;
    },
    repo: (full: string, token: string) =>
      api("/repos/" + full, token, repo.pick({ default_branch: true })),
    tree: (full: string, branch: string, token: string) =>
      api(
        "/repos/" +
          full +
          "/git/trees/" +
          encodeURIComponent(branch) +
          "?recursive=1",
        token,
        z.object({
          sha: z.string(),
          truncated: z.boolean(),
          tree: z.array(
            z.object({
              path: z.string(),
              type: z.string(),
              sha: z.string(),
              size: z.number().optional(),
            }),
          ),
        }),
      ),
    async blob(full: string, sha: string, token: string) {
      const data = await api(
        "/repos/" + full + "/git/blobs/" + sha,
        token,
        z.object({ content: z.string(), encoding: z.literal("base64") }),
      );
      return Buffer.from(data.content, "base64");
    },
    async commit(full: string, branch: string, path: string, token: string) {
      const data = await api(
        "/repos/" +
          full +
          "/commits?" +
          new URLSearchParams({
            sha: branch,
            ...(path ? { path } : {}),
            per_page: "1",
          }),
        token,
        z
          .array(
            z.object({
              sha: z.string(),
              commit: z.object({
                tree: z.object({ sha: z.string() }),
                message: z.string(),
                author: z.object({ name: z.string() }),
              }),
            }),
          )
          .nonempty(),
      );
      return data[0];
    },
  };
}
