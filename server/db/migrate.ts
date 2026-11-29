import { migrationTarget } from "./migration-target.js";

const url = migrationTarget(process.env);
if (url !== null) {
  const { connect, migrate } = await import("./client.js");
  const db = connect(url);
  try {
    await migrate(db);
  } finally {
    if (db.kind === "postgres") await db.client.$client.end();
    else await db.client.$client.close();
  }
}
