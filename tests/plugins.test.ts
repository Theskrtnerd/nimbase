import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { skillName } from "../shared/skills";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const root = "plugins/nimbase/";
const address = "https://skills.nimbase.ai/mcp";

test("every plugin manifest names the same plugin, version and connector", () => {
  const manifests = [
    read(root + ".claude-plugin/plugin.json"),
    read(root + ".cursor-plugin/plugin.json"),
    read(root + "plugin.json"),
  ];
  for (const manifest of manifests) {
    expect(manifest.name).toBe("nimbase");
    expect(manifest.version).toBe(read("package.json").version);
    expect(manifest.description).toBe(manifests[0].description);
  }
  expect(manifests[0].mcpServers.nimbase).toEqual({
    type: "http",
    url: address,
  });
  expect(read(root + "mcp.json").mcpServers.nimbase).toMatchObject({
    type: "streamable-http",
    url: address,
  });
});

test("every marketplace lists the plugin folder", () => {
  expect(read(".claude-plugin/marketplace.json").plugins).toMatchObject([
    { name: "nimbase", source: "./plugins/nimbase" },
  ]);
  expect(read(".cursor-plugin/marketplace.json").plugins).toMatchObject([
    { name: "nimbase", source: "./plugins/nimbase" },
  ]);
  expect(read(".agents/plugins/marketplace.json").plugins).toMatchObject([
    { name: "nimbase", source: { source: "local", path: "./plugins/nimbase" } },
  ]);
});

test("the built-in skill has valid front matter", () => {
  const text = readFileSync(root + "skills/team-skills/SKILL.md", "utf8");
  const meta = parse(text.split("---")[1]);
  expect(skillName.parse(meta.name)).toBe("team-skills");
  expect(meta.description.length).toBeLessThanOrEqual(1024);
});
