import { login } from "../cli/auth.js";
import { expect, test, vi } from "vitest";
import { run } from "../cli/run.js";
import { app, person, db } from "./app.js";
import { membership } from "../server/db/schema.js";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
test("signs in, compares, syncs and publishes skill folders", async () => {
  const owner = await person("Moss", "moss@ridge.example");
  const ws = await (
    await owner.request("workspaces", "POST", { name: "Ridge" })
  ).json();
  const home = await fs.mkdtemp(join(tmpdir(), "nimbase-")),
    root = join(home, ".agents", "skills"),
    links = join(home, ".claude", "skills");
  const output: string[] = [];
  const enter = vi.fn(async () => {});
  let cookie = owner.cookie,
    unsafe = false;
  const send: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    if (unsafe && new URL(req.url).pathname === "/api/skills/unsafe")
      return Response.json({
        version: 1,
        files: [{ path: "../escape", content: "bad" }],
      });
    return app.fetch(req);
  };
  const open = async (url: string) => {
    const start = await send(url, { headers: { cookie, accept: "text/html" } });
    const query = new URL(start.headers.get("location")!, url).search.slice(1);
    const decision = await app.request("/api/auth/oauth2/consent", {
      method: "POST",
      headers: {
        cookie,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({ oauth_query: query, accept: true }),
    });
    await fetch((await decision.json()).url);
  };
  const env = {};
  const command = (args: string[], terminal = true) => {
    output.length = 0;
    return run(args, {
      home,
      env,
      fetch: send,
      terminal,
      enter,
      open,
      write: (s) => output.push(s),
      error: (s) => output.push(s),
    });
  };
  const login = () => command(["login", "--url", "http://localhost:5173"]);
  const names = ["same", "update", "both", "changed", "gone", "keep"];
  const create = (name: string) =>
    owner.request("skills", "POST", {
      name,
      description: "Guide",
      instructions: "First",
    });
  const update = (name: string) =>
    owner.request("skills/" + name, "PUT", {
      description: "Guide",
      instructions: "Second",
    });
  try {
    expect(await command(["--version"])).toBe(0);
    expect(await command(["--help"])).toBe(0);
    expect(await command(["status"])).toBe(1);
    expect(output).toContain("Sign in first with nimbase login.");
    expect(await login()).toBe(0);
    expect(output).toContain("Signed in as moss@ridge.example in Ridge.");
    expect(output[0]).toBe(
      "Opening your browser to sign in. If it does not open, visit:",
    );
    expect(output[1]).toMatch(/^http:/);
    const authPath = join(home, ".nimbase", "auth.json");
    const auth = JSON.parse(await fs.readFile(authPath, "utf8"));
    expect((await fs.stat(authPath)).mode & 511).toBe(384);
    await fs.writeFile(
      authPath,
      JSON.stringify({ ...auth, accessToken: "expired" }),
    );
    for (const n of names) await create(n);
    expect(await command(["sync"], false)).toBe(1);
    expect(await fs.stat(root).catch(() => null)).toBeNull();
    expect(await command(["sync"])).toBe(0);
    expect(enter).toHaveBeenCalledOnce();
    expect(await fs.stat(links).catch(() => null)).toBeNull();
    await fs.writeFile(join(root, "same", ".DS_Store"), Buffer.from([255]));
    for (const n of ["changed", "both", "keep"])
      await fs.writeFile(join(root, n, "local"), "edit");
    for (const n of ["update", "both"]) await update(n);
    for (const n of ["gone", "keep"])
      await owner.request("skills/" + n, "DELETE");
    await fs.mkdir(links, { recursive: true });
    await fs.mkdir(join(links, "blocked"));
    await create("blocked");
    await create("fresh");
    expect(await command(["status"])).toBe(0);
    for (const line of [
      "1 up to date.",
      "update   update  v1 → v2",
      "changed in both   both  v1 → v2",
      "changed here   changed",
      "removed   keep",
      "blocked   blocked",
      "changed here: nimbase publish <name>",
      "changed in both: nimbase publish <name> --force keeps yours. Delete the folder and run nimbase sync to take the team's.",
      "blocked: a folder with this name already exists. Remove it, then run nimbase sync.",
      "new   fresh",
    ])
      expect(output).toContain(line);
    expect(await command(["sync", "--yes"])).toBe(0);
    expect(await fs.readFile(join(root, "both", "local"), "utf8")).toBe("edit");
    expect(await fs.readFile(join(root, "keep", "local"), "utf8")).toBe("edit");
    expect(await fs.stat(join(root, "gone")).catch(() => null)).toBeNull();
    expect(await fs.readlink(join(links, "fresh"))).toBe(join(root, "fresh"));
    expect(output).toContain("4 skills synced.");
    expect(await command(["sync", "--yes"])).toBe(0);
    expect(output).toContain("Nothing to sync.");
    await update("same");
    expect(await command(["sync", "--yes"])).toBe(0);
    expect(output).toContain("1 skill synced.");
    expect(await fs.readFile(join(root, "same", "SKILL.md"), "utf8")).toContain(
      "Second",
    );
    await fs.writeFile(join(root, "fresh", "edit"), "local");
    await update("fresh");
    expect(await command(["status"])).toBe(0);
    expect(output).toContain("changed in both   fresh  v1 → v2");
    await fs.rm(join(root, "fresh"), { recursive: true });
    expect(await command(["status"])).toBe(0);
    expect(output.some((s) => s.startsWith("new   fresh"))).toBe(true);
    expect(await command(["sync", "--yes"])).toBe(0);
    expect(
      await fs.readFile(join(links, "fresh", "SKILL.md"), "utf8"),
    ).toContain("Second");
    expect(await command(["publish", "absent"])).toBe(1);
    expect(output).toContain(
      "No skill folder named absent in ~/.agents/skills or ~/.claude/skills.",
    );
    const folder = join(links, "native");
    await fs.mkdir(folder);
    await fs.writeFile(
      join(folder, "SKILL.md"),
      "---\nname: native\ndescription: Guide\n---\nFirst",
    );
    await fs.writeFile(join(folder, ".notes"), "notes");
    expect(await command(["publish", "native"])).toBe(0);
    expect(
      JSON.parse(
        await fs.readFile(join(home, ".nimbase", "skills.json"), "utf8"),
      ),
    ).toContainEqual(expect.objectContaining({ name: "native", path: folder }));
    expect(await fs.readlink(join(root, "native"))).toBe(folder);
    expect(await command(["status"])).toBe(0);
    expect(output.some((line) => line.includes("native"))).toBe(false);
    await update("native");
    expect(await command(["sync", "--yes"])).toBe(0);
    expect(await fs.readFile(join(folder, "SKILL.md"), "utf8")).toContain(
      "Second",
    );
    expect(await fs.readFile(join(folder, ".notes"), "utf8")).toBe("notes");
    await fs.writeFile(
      join(links, "blocked", "SKILL.md"),
      "---\nname: blocked\ndescription: Guide\n---\nReplacement",
    );
    expect(await command(["publish", "blocked"])).toBe(1);
    expect(output).toContain(
      "blocked already exists in the team's registry. Use --force to publish this folder as its next version.",
    );
    expect(await command(["publish", "blocked", "--force"])).toBe(0);
    expect(output).toContain("Published blocked v2.");
    expect(await command(["publish", "both"])).toBe(1);
    expect(output.join(" ")).toContain("--force");
    expect(await command(["publish", "both", "--force"])).toBe(0);
    await fs.mkdir(join(root, "local"));
    await fs.writeFile(
      join(root, "local", "SKILL.md"),
      "---\nname: local\ndescription: Guide\n---\nFirst",
    );
    expect(await command(["publish", "local"])).toBe(0);
    await fs.writeFile(join(root, "local", "extra"), "text");
    expect(await command(["publish", "local", "-m", "Edit"])).toBe(0);
    expect(output).toContain("Published local v2.");
    expect(await command(["publish", "local"])).toBe(0);
    expect(output).toContain("Nothing changed.");
    await create("unsafe");
    unsafe = true;
    expect(await command(["sync", "--yes"])).toBe(1);
    expect(output.join(" ")).toContain("Unsafe skill file path");
    expect(await fs.stat(join(root, "escape")).catch(() => null)).toBeNull();
    const reader = await person("Reed", "reed@ridge.example");
    await db.client
      .insert(membership)
      .values({ workspaceId: ws.id, userId: reader.userId, role: "member" });
    await owner.request("skills/local/access", "PUT", {
      grants: [{ kind: "workspace", level: "use" }],
    });
    cookie = reader.cookie;
    expect(await login()).toBe(0);
    expect(await command(["publish", "local"])).toBe(1);
    expect(await command(["logout"])).toBe(0);
    expect(await command(["status"])).toBe(1);
    expect(await fs.stat(join(root, "local"))).toBeTruthy();
  } finally {
    await fs.rm(home, { recursive: true, force: true });
  }
}, 30000);

test.each([
  "authorization_endpoint",
  "registration_endpoint",
  "token_endpoint",
])("rejects foreign %s before registration", async (key) => {
  const address = "http://localhost:5173";
  const send = vi.fn(async () =>
    Response.json({
      authorization_endpoint: address + "/authorize",
      registration_endpoint: address + "/register",
      token_endpoint: address + "/token",
      [key]: "https://foreign.example/endpoint",
    }),
  );
  const open = vi.fn();
  await expect(login(address, send, open, vi.fn())).rejects.toThrow(
    "Invalid sign-in endpoint.",
  );
  expect(send).toHaveBeenCalledTimes(1);
  expect(open).not.toHaveBeenCalled();
});
