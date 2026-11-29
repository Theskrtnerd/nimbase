import { mkdirSync } from "node:fs";
import { drizzle as pglite } from "drizzle-orm/pglite";
import { drizzle as postgres } from "drizzle-orm/node-postgres";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/node-postgres/migrator";
import { env } from "../env.js";
export function connect(url = env.DATABASE_URL, path = ".data/pglite") {
  if (url) return { kind: "postgres" as const, client: postgres(url) };
  if (path === ".data/pglite") mkdirSync(".data", { recursive: true });
  return { kind: "pglite" as const, client: pglite(path) };
}
export type Database = ReturnType<typeof connect>;
export async function migrate(db: Database) {
  const config = { migrationsFolder: "server/db/migrations" };
  if (db.kind === "postgres") await migratePostgres(db.client, config);
  else await migratePglite(db.client, config);
}
