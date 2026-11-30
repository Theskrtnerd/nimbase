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
serve({
  fetch: (request, bindings) => {
    if (env.TRUST_PROXY !== "true") {
      const address = bindings.incoming.socket.remoteAddress;
      if (address) request.headers.set("x-forwarded-for", address);
      else request.headers.delete("x-forwarded-for");
    }
    return app.fetch(request, bindings);
  },
  port: env.PORT,
});
