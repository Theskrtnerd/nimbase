import { mkdirSync } from "node:fs";
import { drizzle as pglite } from "drizzle-orm/pglite";
import { drizzle as postgres } from "drizzle-orm/node-postgres";
import { env } from "../env.js";
function connect() {
  if (env.DATABASE_URL)
    return { kind: "postgres" as const, client: postgres(env.DATABASE_URL) };
  mkdirSync(".data", { recursive: true });
  return { kind: "pglite" as const, client: pglite(".data/pglite") };
}
export const database = connect();
