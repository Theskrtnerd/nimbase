import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { cases } from "./cases.js";
import { rpc } from "./connect.js";
import {
  AgentUnavailable,
  preflight,
  runAgent,
  type Agent,
  type Trace,
} from "./agents.js";
export function gate(entry: (typeof cases)[number], names: string[]) {
  const missing = entry.requires.filter((n) =>
    Array.isArray(n)
      ? !n.some((tool) => names.includes(tool))
      : !names.includes(n),
  );
  if (missing.length)
    return { result: "blocked", why: "Missing " + missing.join(", ") };
  if (!entry.check) return { result: "unchecked", why: "No check defined" };
}
async function run(
  entry: (typeof cases)[number],
  agent: Agent,
  ready: Set<Agent>,
) {
  const start = Date.now(),
    root = await mkdtemp(join(tmpdir(), "nimbase-eval-")),
    dir = join(root, "work");
  const child = fork(
    new URL("./server.ts", import.meta.url),
    [String(entry.id), agent],
    {
      execArgv: ["--import", "tsx"],
      env: { PATH: process.env.PATH, NODE_ENV: "test" },
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    },
  );
  const stopped = once(child, "exit");
  const unexpected = stopped.then(([code]) => {
    throw new Error("Eval server exited " + code);
  });
  unexpected.catch(() => {});
  let trace: Trace = { toolCalls: [], finalText: "" },
    result = "error",
    why: string;
  try {
    const [{ url, token, prompt }] = await Promise.race([
      once(child, "message"),
      unexpected,
    ]);
    const list = await rpc(fetch, url, token, "tools/list");
    const skip = gate(
      entry,
      list.tools.map((t: { name: string }) => t.name),
    );
    if (skip) ({ result, why } = skip);
    else {
      if (!ready.has(agent)) {
        preflight(agent);
        ready.add(agent);
      }
      await mkdir(dir);
      for (const [path, data] of Object.entries(entry.files ?? {})) {
        const file = join(dir, path);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, data);
      }
      trace = await runAgent(
        agent,
        dir,
        join(root, "home"),
        url,
        token,
        prompt,
      );
      const checked = once(child, "message");
      child.send(trace);
      const [answer] = await Promise.race([checked, unexpected]);
      if (answer.error) throw new Error(answer.error);
      result = answer.pass ? "pass" : "fail";
      why = answer.why;
    }
  } catch (e) {
    if (e instanceof AgentUnavailable) throw e;
    why = e instanceof Error ? e.message : String(e);
  } finally {
    child.kill();
    await stopped;
    await rm(root, { recursive: true, force: true });
  }
  return {
    case: entry.id,
    group: entry.group,
    agent,
    result,
    toolCalls: trace.toolCalls.length,
    toolErrors: trace.toolCalls.filter((t) => t.isError).length,
    seconds: (Date.now() - start) / 1000,
    why,
    trace,
  };
}
async function main() {
  const { values } = parseArgs({
    options: {
      agent: { type: "string", default: "both" },
      case: { type: "string" },
      group: { type: "string" },
      parallel: { type: "string", default: "1" },
    },
  });
  const agents: Agent[] =
    values.agent === "both"
      ? ["claude", "codex"]
      : values.agent === "claude" || values.agent === "codex"
        ? [values.agent]
        : [];
  const parallel = Number(values.parallel);
  if (!agents.length || !Number.isSafeInteger(parallel) || parallel < 1)
    throw new Error("Invalid agent or parallel count");
  const selected = cases.filter(
    (c) =>
      (!values.group || values.group === c.group) &&
      (!values.case || values.case.split(",").includes(String(c.id))),
  );
  if (!selected.length) throw new Error("No matching cases");
  const ready = new Set<Agent>();
  const jobs = selected.flatMap((c) =>
      agents.map((a) => () => run(c, a, ready)),
    ),
    results: Awaited<ReturnType<typeof run>>[] = [];
  async function worker() {
    try {
      for (let job = jobs.shift(); job; job = jobs.shift())
        results.push(await job());
    } catch (e) {
      jobs.length = 0;
      throw e;
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(parallel, jobs.length) }, worker),
  );
  results.sort((a, b) => a.case - b.case || a.agent.localeCompare(b.agent));
  console.table(results, [
    "case",
    "group",
    "agent",
    "result",
    "toolCalls",
    "toolErrors",
    "seconds",
    "why",
  ]);
  for (const agent of agents)
    console.log(
      agent,
      ...["pass", "fail", "blocked", "unchecked", "error"].map(
        (s) =>
          (({ pass: "passed", fail: "failed" })[s] ?? s) +
          " " +
          results.filter((r) => r.agent === agent && r.result === s).length,
      ),
    );
  await mkdir("evals/results", { recursive: true });
  await writeFile(
    "evals/results/" + new Date().toISOString().replaceAll(":", "-") + ".json",
    JSON.stringify(results, null, 2) + "\n",
  );
  if (results.some((r) => ["error", "fail"].includes(r.result)))
    process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
