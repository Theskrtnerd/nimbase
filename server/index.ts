import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { connect, migrate } from "./db/client.js";
import { env } from "./env.js";
const db = connect();
await migrate(db);
serve({ fetch: createApp(db).fetch, port: env.PORT });
