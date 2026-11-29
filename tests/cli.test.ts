import { expect, test } from "vitest";
import { run } from "../cli/run.js";
import manifest from "../package.json" with { type: "json" };
test("prints the package version", () =>
  expect(run(["--version"])).toBe(manifest.version));
test.each([[], ["--help"]].map((args) => ({ args })))(
  "prints usage for $args",
  ({ args }) => {
    expect(run(args)).toBe("Usage: nimbase [--version | --help]");
  },
);
