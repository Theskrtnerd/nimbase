import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
test("checks the embedded database", async () => {
  const cwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), "nimbase-"));
  vi.stubEnv("DATABASE_URL", "");
  try {
    process.chdir(dir);
    const { app } = await import("../server/app.js");
    const { database } = await import("../server/db/client.js");
    try {
      const response = await app.request("/api/health");
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, database: "pglite" });
    } finally {
      if (database.kind === "pglite") await database.client.$client.close();
    }
  } finally {
    process.chdir(cwd);
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
});
