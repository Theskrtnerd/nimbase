import manifest from "../package.json" with { type: "json" };
import { parseArgs } from "node:util";
const usage = "Usage: nimbase [--version | --help]";
export function run(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { version: { type: "boolean" }, help: { type: "boolean" } },
  });
  return values.version ? manifest.version : usage;
}
