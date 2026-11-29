import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import type { Health } from "../shared/health.js";
import { database } from "./db/client.js";
export const app = new Hono();
app.get("/api/health", async (c) => {
  await database.client.execute(sql`select 1`);
  return c.json({ ok: true, database: database.kind } satisfies Health);
});
if (process.env.NODE_ENV === "production") {
  app.all("/api/*", (c) => c.notFound());
  app.use("/*", serveStatic({ root: "dist/web" }));
  app.get("/*", serveStatic({ path: "dist/web/index.html" }));
}
