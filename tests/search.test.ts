import { expect, test } from "vitest";
import { searchSkills } from "../server/operations/search.js";

test("ranks distinct matching words and preserves ties", () => {
  const skills = ["review", "deploy-review", "deploy", "boxes"].map((name) => ({
    name,
    description: "",
  }));
  const names = (query: string) =>
    searchSkills(skills, query).map((s) => s.name);
  expect(names("reviews deploying reviews")).toEqual([
    "deploy-review",
    "review",
    "deploy",
  ]);
  expect(names("unrelated REVIEW")).toEqual(["review", "deploy-review"]);
  expect(names("box")).toEqual(["boxes"]);
  expect(names("in to de")).toEqual([]);
  expect(names("absent")).toEqual([]);
});
