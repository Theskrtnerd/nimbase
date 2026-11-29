import { expect, it, vi } from "vitest";
import { connect } from "../server/db/client.js";
import { migrationTarget } from "../server/db/migration-target.js";

it("serves health through the function app", async () => {
  const db = connect("", "memory://");
  vi.doMock("../server/db/client.js", () => ({ connect: () => db }));
  try {
    const { app } = await import("../server/vercel.js");
    const response = await app.fetch(
      new Request("http://localhost/api/health"),
    );
    expect(await response.json()).toEqual({ ok: true, database: "pglite" });
  } finally {
    vi.doUnmock("../server/db/client.js");
    if (db.kind === "pglite") await db.client.$client.close();
  }
});

it("selects the migration database and skips preview builds", () => {
  const urls = { DATABASE_URL_UNPOOLED: "direct", DATABASE_URL: "pooled" };
  expect(migrationTarget({ ...urls, VERCEL_ENV: "preview" })).toBeNull();
  expect(migrationTarget({ ...urls, VERCEL_ENV: "production" })).toBe("direct");
  expect(migrationTarget({ DATABASE_URL: "pooled" })).toBe("pooled");
  expect(migrationTarget({})).toBe("");
});
