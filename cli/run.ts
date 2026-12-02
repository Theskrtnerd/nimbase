import { connector } from "./connector.js";
import manifest from "../package.json" with { type: "json" };
import * as fs from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { promisify, parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { randomUUID } from "node:crypto";
import { exchange, login, type Auth } from "./auth.js";
import {
  directory,
  stat,
  readFiles,
  current,
  hash,
  writeFolder,
  save,
  name,
  type File,
} from "./files.js";
const defaults = {
  fetch: globalThis.fetch,
  home: homedir(),
  env: process.env,
  terminal: !!process.stdin.isTTY,
  write: console.log,
  error: console.error,
  open: async (url: string) => {
    await promisify(execFile)(
      process.platform === "darwin"
        ? "open"
        : process.platform === "win32"
          ? "rundll32"
          : "xdg-open",
      process.platform === "win32"
        ? ["url.dll,FileProtocolHandler", url]
        : [url],
    );
  },
  enter: async () => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      await rl.question("");
    } finally {
      rl.close();
    }
  },
};
const usage =
  "Usage: nimbase login [--url <address>]\n       nimbase logout\n       nimbase status\n       nimbase sync [--yes]\n       nimbase publish <name> [-m <message>] [--force]\n       nimbase commands\n       nimbase <command> [--flag value]\n       nimbase --help | --version";
type RecordEntry = {
  name: string;
  version: number;
  hash: string;
  path?: string;
};
export async function run(
  args: string[],
  effects: Partial<typeof defaults> = {},
) {
  const io = { ...defaults, ...effects };
  try {
    const local = ["login", "logout", "publish", "sync", "status"];
    const remoteCommand =
      args[0] && !args[0].startsWith("-") && !local.includes(args[0]);
    const {
      values,
      positionals: [command, arg, ...extra],
    } = parseArgs({
      args: remoteCommand ? [args[0]] : args,
      allowPositionals: true,
      options: {
        version: { type: "boolean" },
        help: { type: "boolean" },
        url: { type: "string" },
        yes: { type: "boolean" },
        force: { type: "boolean" },
        message: { type: "string", short: "m" },
      },
    });
    if (values.version || values.help || !command) {
      io.write(values.version ? manifest.version : usage);
      return 0;
    }
    if (
      (!remoteCommand && !local.includes(command)) ||
      extra.length ||
      (command === "publish" ? !arg : arg)
    )
      throw new Error(usage);
    const config = io.env.NIMBASE_HOME || join(io.home, ".nimbase"),
      authPath = join(config, "auth.json"),
      index = join(config, "skills.json");
    if (command === "logout") {
      await fs.rm(authPath, { force: true });
      io.write("Signed out.");
      return 0;
    }
    let auth: Auth;
    if (command === "login") {
      const address = new URL(
        values.url ?? io.env.NIMBASE_URL ?? "https://skills.nimbase.ai",
      ).origin;
      auth = await login(address, io.fetch, io.open, io.write);
      await fs.mkdir(config, { recursive: true, mode: 0o700 });
      await fs.chmod(config, 0o700);
      await save(authPath, auth);
    } else {
      if (!(await stat(authPath)))
        throw new Error("Sign in first with nimbase login.");
      auth = JSON.parse(await fs.readFile(authPath, "utf8"));
    }
    async function request(path: string, init?: RequestInit) {
      const send = () =>
        io.fetch(auth.address + path, {
          ...init,
          headers: {
            ...init?.headers,
            authorization: "Bearer " + auth.accessToken,
            "content-type": "application/json",
          },
        });
      let res = auth.expiry <= Date.now() ? null : await send();
      if (!res || res.status === 401) {
        try {
          auth = await exchange(io.fetch, auth, {
            grant_type: "refresh_token",
            refresh_token: auth.refreshToken,
          });
          await save(authPath, auth);
        } catch {
          throw new Error("Sign in again with nimbase login.");
        }
        res = await send();
        if (res.status === 401)
          throw new Error("Sign in again with nimbase login.");
      }
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && data.message === "The team's copy changed.")
          throw new Error(
            "The team's copy changed since the last sync. --force publishes this copy on top while the other version stays in history.",
          );
        throw new Error(data.message);
      }
      return data;
    }
    if (remoteCommand)
      return await connector(command, args.slice(1), request, io.write);
    const api = (path: string, init?: RequestInit) =>
      request("/api/" + path, init);
    if (command === "login") {
      const s = await api("session");
      io.write(
        s.workspace
          ? "Signed in as " + s.user.email + " in " + s.workspace.name + "."
          : "Create or join a workspace in the web app.",
      );
      return 0;
    }
    const records: RecordEntry[] = (await stat(index))
      ? JSON.parse(await fs.readFile(index, "utf8"))
      : [];
    const agents = join(io.home, ".agents"),
      claude = join(io.home, ".claude"),
      root = join(agents, "skills"),
      links = join(claude, "skills");
    for (const p of [agents, root, claude, links]) {
      const s = await stat(p);
      if (s && !s.isDirectory())
        throw new Error("Expected a real directory at " + p);
    }
    for (const r of records) {
      const n = name(r.name);
      if (
        r.path !== undefined &&
        r.path !== join(root, n) &&
        r.path !== join(links, n)
      )
        throw new Error("Invalid managed skill path.");
    }
    function other(n: string, folder: string) {
      return join(folder === join(root, n) ? links : root, n);
    }
    async function ownsLink(target: string, folder: string) {
      return (
        (await stat(target))?.isSymbolicLink() &&
        (await fs.readlink(target)) === folder
      );
    }
    async function link(n: string, folder: string) {
      const target = other(n, folder);
      if (dirname(target) === root) await directory(agents);
      else if (!(await stat(claude))) return;
      await directory(dirname(target));
      if (!(await stat(target))) await fs.symlink(folder, target, "dir");
    }
    async function record(
      n: string,
      version: number,
      digest: string,
      path: string,
    ) {
      const i = records.findIndex((r) => r.name === n);
      records.splice(i < 0 ? records.length : i, i < 0 ? 0 : 1, {
        name: n,
        version,
        hash: digest,
        path,
      });
      await save(index, records);
    }
    const remote: { name: string; version: number }[] = await api("skills");
    if (command === "publish") {
      const n = name(arg),
        r = records.find((s) => s.name === n);
      let folder = r?.path ?? join(root, n);
      if (!r && !(await stat(folder))?.isDirectory()) folder = join(links, n);
      if (!(await stat(folder))?.isDirectory())
        throw new Error(
          "No skill folder named " +
            n +
            " in ~/.agents/skills or ~/.claude/skills.",
        );
      if (!r && !values.force && remote.some((s) => s.name === n))
        throw new Error(
          n +
            " already exists in the team's registry. Use --force to publish this folder as its next version.",
        );
      const files = await readFiles(folder);
      if (!files.some((f) => f.path === "SKILL.md"))
        throw new Error("SKILL.md is required.");
      const result = await api("skills/" + n + "/files", {
        method: "PUT",
        body: JSON.stringify({
          files,
          message: values.message ?? "Publish from the CLI",
          base: values.force ? undefined : r?.version,
        }),
      });
      await record(n, result.version, hash(files), folder);
      await link(n, folder);
      io.write(
        remote.find((skill) => skill.name === n)?.version === result.version
          ? "Nothing changed."
          : "Published " + n + " v" + result.version + ".",
      );
      return 0;
    }
    const rows = [];
    for (const n of new Set([...remote, ...records].map((s) => name(s.name)))) {
      const team = remote.find((s) => s.name === n),
        r = records.find((s) => s.name === n),
        folder = r?.path ?? join(root, n),
        exists = await stat(folder),
        target = other(n, folder),
        changed = r && exists && (await current(folder)) !== r.hash;
      const state = !team
        ? "removed"
        : !r || !exists
          ? exists ||
            ((await stat(target)) && !(r && (await ownsLink(target, folder))))
            ? "blocked"
            : "new"
          : changed
            ? team.version !== r.version
              ? "changed in both"
              : "changed here"
            : team.version !== r.version
              ? "update"
              : "up to date";
      rows.push({ n, r, team, folder, state });
    }
    rows.sort(
      (a, b) => a.state.localeCompare(b.state) || a.n.localeCompare(b.n),
    );
    for (const { n, r, team, state } of rows.filter(
      (x) => x.state !== "up to date",
    ))
      io.write(
        state +
          "   " +
          n +
          (r && team && r.version !== team.version
            ? "  v" + r.version + " → v" + team.version
            : ""),
      );
    if (command === "status") {
      io.write(
        rows.filter((x) => x.state === "up to date").length + " up to date.",
      );
      for (const state of new Set(rows.map((x) => x.state))) {
        const hint = {
          "changed here": "nimbase publish <name>",
          "changed in both":
            "nimbase publish <name> --force keeps yours. Delete the folder and run nimbase sync to take the team's.",
          blocked:
            "a folder with this name already exists. Remove it, then run nimbase sync.",
          new: "nimbase sync",
          removed: "nimbase sync",
          update: "nimbase sync",
        }[state];
        if (hint) io.write(state + ": " + hint);
      }
      return 0;
    }
    const plan = rows.filter((x) =>
      ["new", "removed", "update"].includes(x.state),
    );
    if (!plan.length) {
      io.write(
        rows.every((x) => x.state === "up to date")
          ? "Everything is up to date."
          : "Nothing to sync.",
      );
      return 0;
    }
    if (!values.yes) {
      if (!io.terminal) throw new Error("Rerun with --yes to sync.");
      io.write("Press Enter to sync, or Ctrl+C to cancel.");
      await io.enter();
    }
    let count = 0;
    for (const { n, r, team, folder, state } of plan) {
      const target = other(n, folder);
      if (state === "removed") {
        if ((await current(folder)) === r!.hash) {
          await fs.rm(folder, { recursive: true });
          if (await ownsLink(target, folder)) await fs.unlink(target);
        } else if (await stat(folder)) io.write("Kept local folder " + n + ".");
        else if (await ownsLink(target, folder)) await fs.unlink(target);
        records.splice(records.indexOf(r!), 1);
        await save(index, records);
        count++;
        continue;
      }
      const detail: { version: number; files: File[] } = await api(
        "skills/" + n,
      );
      if (detail.version !== team!.version)
        throw new Error("The team's copy changed. Run nimbase sync again.");
      await directory(dirname(dirname(folder)));
      await directory(dirname(folder));
      const stage = await fs.mkdtemp(join(dirname(folder), ".sync-"));
      try {
        const files = detail.files.filter(
          (file) => file.path.split("/").at(-1) !== ".DS_Store",
        );
        await writeFolder(stage, files);
        if (r && state === "update") {
          if ((await current(folder)) !== r.hash) {
            io.write("Skipped changed folder " + n + ".");
            continue;
          }
          const backup = folder + "." + randomUUID();
          await fs.rename(folder, backup);
          try {
            if ((await current(backup)) !== r.hash)
              throw new Error("Local folder changed.");
            await fs.rename(stage, folder);
          } catch (e) {
            await fs.rename(backup, folder);
            throw e;
          }
          await fs.rm(backup, { recursive: true });
        } else {
          if (
            ((await stat(target)) &&
              !(r && (await ownsLink(target, folder)))) ||
            (await stat(folder))
          )
            continue;
          await fs.mkdir(folder);
          try {
            await fs.rename(stage, folder);
          } catch (e) {
            await fs.rmdir(folder);
            throw e;
          }
        }
        await record(n, detail.version, hash(files), folder);
        await link(n, folder);
        count++;
      } finally {
        await fs.rm(stage, { recursive: true, force: true });
      }
    }
    io.write(count + (count === 1 ? " skill synced." : " skills synced."));
    return 0;
  } catch (e) {
    io.error(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
