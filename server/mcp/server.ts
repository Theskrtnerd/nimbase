import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { Database } from "../db/client.js";
import type { Sender } from "../email.js";
import { listSkills, SkillError, type Access } from "../skills.js";
import { operations } from "../operations.js";
export async function handleMcp(
  request: Request,
  db: Database["client"],
  access: (Access & { role: string }) | null,
  agent: string,
  origin: string,
  secret: string,
  sender: Sender | null,
  fetcher: typeof fetch = fetch,
) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const message: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  let listing = "";
  if (
    access &&
    z.object({ method: z.literal("initialize") }).safeParse(message).success
  ) {
    const skills = await listSkills(db, access, false, false, true);
    if (skills.length) listing = "\n\nSkills in this workspace:";
    for (const [index, skill] of skills.entries()) {
      const line =
        "\n- " +
        skill.name +
        ": " +
        [...skill.description.replace(/\s+/gu, " ")].slice(0, 120).join("");
      if (listing.length + line.length > 1200) {
        listing +=
          "\nAnd " +
          (skills.length - index) +
          " more. Call find_skills to see them.";
        break;
      }
      listing += line;
    }
  }
  const server = new McpServer(
    { name: "Nimbase", version: "1" },
    {
      instructions:
        "Nimbase holds this team's agent skills: the team's own instructions for how to do a kind of task, such as writing release notes or reviewing code. Before you start a task, call find_skills to see whether the team has a skill for it. If one fits, call use_skill and follow it. Call get_guide before you save a skill." +
        listing,
    },
  );
  async function run(action: (a: Access) => Promise<string> | string) {
    try {
      if (!access)
        throw new SkillError(403, "Create a workspace at " + origin + ".");
      return {
        content: [{ type: "text" as const, text: await action(access) }],
      };
    } catch (e) {
      return {
        isError: true,
        ...(e instanceof SkillError ? { _meta: { status: e.status } } : {}),
        content: [
          {
            type: "text" as const,
            text:
              e instanceof SkillError
                ? e.message
                : "The tool could not complete.",
          },
        ],
      };
    }
  }
  const closed = { destructiveHint: false, openWorldHint: false };
  const annotations = { readOnlyHint: true, ...closed };
  const adds = { readOnlyHint: false, ...closed };
  const replaces = { ...adds, destructiveHint: true };
  const effects = { read: annotations, write: adds, replace: replaces };
  for (const op of operations) {
    if (op.admin && access?.role !== "admin") continue;
    server.registerTool(
      op.name,
      {
        title: op.title,
        description: op.description,
        inputSchema: op.input,
        annotations: effects[op.effect],
      },
      (input: Record<string, unknown>) =>
        run((access) =>
          op.run({ db, access, agent, origin, secret, sender, fetcher }, input),
        ),
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
