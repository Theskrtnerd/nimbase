import { expect, test } from "vitest";
import { healthSchema } from "../shared/health.js";
test.each(["pglite", "postgres"])("accepts %s", (database) => {
  expect(healthSchema.safeParse({ ok: true, database }).success).toBe(true);
});
test("rejects an unknown database", () => {
  expect(healthSchema.safeParse({ ok: true, database: "other" }).success).toBe(
    false,
  );
});
