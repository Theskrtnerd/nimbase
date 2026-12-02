import { createAdaptorServer } from "@hono/node-server";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import type { Trace } from "./agents.js";
let fetchApp: (r: Request) => Promise<Response> | Response = () =>
  new Response(null, { status: 503 });
const server = createAdaptorServer({ fetch: (r) => fetchApp(r) });
server.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
if (!address || typeof address === "string") throw new Error("Missing port");
process.env.PORT = String(address.port);
const origin = (process.env.APP_URL = "http://localhost:" + address.port);
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
const { seed } = await import("./seed.js"),
  { connection } = await import("./connect.js"),
  { cases, snapshot } = await import("./cases.js");
const entry = cases.find((c) => c.id === Number(process.argv[2]))!;
const w = await seed();
await entry.setup?.(w);
fetchApp = w.app.fetch;
const actor = w.actors[entry.actor],
  before = await snapshot(w.db.client);
const token = await connection(
  fetchApp,
  actor.cookie,
  process.argv[3] === "claude" ? "Claude Code" : "Codex",
  origin,
);
process.on("message", async (trace: Trace) => {
  try {
    process.send!(
      entry.check!({
        db: await snapshot(w.db.client),
        before,
        trace,
        actorId: actor.id,
        design: w.design,
      }),
    );
  } catch (e) {
    process.send!({ error: String(e) });
  }
});
process.on("disconnect", () => process.exit());
process.send!({ url: origin + "/mcp", token, prompt: entry.prompt });
