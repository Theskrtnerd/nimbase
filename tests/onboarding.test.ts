import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { skill, skillUse } from "../server/db/schema.js";
import { onboardingStatus } from "../shared/skills.js";
import { app, db, person } from "./app.js";

test("serves public setup instructions without requiring an account", async () => {
  const response = await app.request("/setup.md");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/markdown");
  const text = await response.text();
  expect(text).toContain("http://localhost:5173/mcp");
  expect(text).toContain("topic onboarding");
  expect(text).toContain("example-pr-description");
  expect(text).toContain("Do not silently rewrite project instructions");
});

test("onboarding reports only the signed-in person's accessible skill loads", async () => {
  expect((await app.request("/api/onboarding")).status).toBe(401);
  const first = await person("Lena", "lena@spruce.example");
  const second = await person("Oren", "oren@spruce.example");
  expect(await (await first.request("onboarding")).json()).toEqual({
    connected: false,
    latestUse: null,
  });
  await first.request("workspaces", "POST", { name: "Spruce" });
  await second.request("workspaces", "POST", { name: "Cedar" });
  for (const account of [first, second]) {
    await account.request("skills", "POST", {
      name: "review-changes",
      description: "Review a change",
      instructions: "Check the changed behavior and report findings.",
    });
  }
  const records = await db.client.select().from(skill);
  const own = records.find((row) => row.createdBy === first.userId)!;
  const other = records.find((row) => row.createdBy === second.userId)!;
  const ownTime = new Date("2026-01-01T10:00:00Z");
  await db.client.insert(skillUse).values([
    {
      skillId: own.id,
      userId: first.userId,
      agent: "Test agent",
      createdAt: ownTime,
    },
    {
      skillId: own.id,
      userId: second.userId,
      agent: "Other person",
      createdAt: new Date("2026-01-02T10:00:00Z"),
    },
    {
      skillId: other.id,
      userId: first.userId,
      agent: "Old access",
      createdAt: new Date("2026-01-03T10:00:00Z"),
    },
  ]);
  const response = await first.request("onboarding");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(onboardingStatus.parse(await response.json())).toEqual({
    connected: false,
    latestUse: {
      name: own.name,
      agent: "Test agent",
      usedAt: ownTime.toISOString(),
    },
  });
  await db.client.delete(skill).where(eq(skill.id, own.id));
  expect(await (await first.request("onboarding")).json()).toEqual({
    connected: false,
    latestUse: null,
  });
});
