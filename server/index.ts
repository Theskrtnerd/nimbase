import { serveStatic } from "@hono/node-server/serve-static";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { connect, migrate } from "./db/client.js";
import { env } from "./env.js";
const db = connect();
await migrate(db);
const app = createApp(db);
if (process.env.NODE_ENV === "production") {
  app.all("/api/*", (c) => c.notFound());
  app.use("/*", serveStatic({ root: "dist/web" }));
  app.get("/*", serveStatic({ path: "dist/web/index.html" }));
}
serve({ fetch: app.fetch, port: env.PORT });
