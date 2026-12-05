export const agentOptions = [
  {
    name: "Claude Code",
    description: "Opens in your terminal",
    group: "coding",
  },
  { name: "Codex", description: "Opens in the Codex app", group: "coding" },
  { name: "Cursor", description: "Installs in Cursor", group: "coding" },
  {
    name: "VS Code",
    description: "Connect Copilot in VS Code",
    group: "coding",
  },
  { name: "Claude", description: "Web, desktop and mobile", group: "chat" },
  { name: "ChatGPT", description: "Connect in your browser", group: "chat" },
  { name: "Other agent", description: "Any MCP client", group: "chat" },
] as const;

export type Agent = (typeof agentOptions)[number]["name"];

export function setupPrompt(origin: string, agent?: Agent) {
  const address = origin + "/mcp";
  const command =
    agent === "Claude Code"
      ? `Use claude mcp add --scope user --transport http nimbase ${address}, then help me run /mcp to sign in.`
      : agent === "Codex"
        ? `Use codex mcp add nimbase --url ${address}, then codex mcp login nimbase.`
        : `Add ${address} as a streamable HTTP MCP server named nimbase.`;
  return `Connect yourself to Nimbase so you can use my skills on a real task.\n\nCheck your existing Nimbase connection first; preserve all other configuration. ${command} Start OAuth sign-in and give me the approval link if needed. Never ask me to paste a token.\n\nAfter connecting, read get_guide with topic onboarding. Call find_skills, ask what I want to work on, and load a relevant skill with use_skill. If no skill fits, help me choose existing instructions or an example. Do not upload project files, save skills, or share anything without my agreement. Tell me which skill you loaded, then help with my task.\n\nSetup and recovery: ${origin}/setup.md`;
}

export function agentLink(agent: Agent, origin: string) {
  const address = origin + "/mcp";
  const prompt = encodeURIComponent(setupPrompt(origin, agent));
  switch (agent) {
    case "Claude Code":
      return `claude-cli://open?q=${prompt}`;
    case "Codex":
      return `codex://new?prompt=${prompt}`;
    case "Cursor":
      return (
        "cursor://anysphere.cursor-deeplink/mcp/install?name=nimbase&config=" +
        encodeURIComponent(btoa(JSON.stringify({ url: address })))
      );
    case "VS Code":
      return (
        "vscode:mcp/install?" +
        encodeURIComponent(
          JSON.stringify({ name: "nimbase", type: "http", url: address }),
        )
      );
    case "Claude":
      return (
        "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Nimbase&connectorUrl=" +
        encodeURIComponent(address)
      );
    case "ChatGPT":
      return "https://chatgpt.com/plugins";
    case "Other agent":
      return undefined;
  }
}

export const firstTaskPrompts = {
  "Use a team skill":
    "Read Nimbase's onboarding guide and find skills relevant to what I am working on. Ask me for the task if needed, load the matching skill, and use it to help me. Tell me which skill and version you loaded. If nothing fits, help me choose a starting point.",
  "Use my instructions":
    "Help me turn one set of my existing project instructions into a reusable Nimbase skill. Ask which file to use and show me the proposed skill before saving it privately. Do not scan or upload other files. Then load the saved skill and apply it to a real task I choose.",
  "Try an example":
    "Read Nimbase's onboarding guide, then get_guide with topic example-pr-description. Help me try these sample instructions on a real change I choose. Do not save anything for this trial. After the useful result, offer to save a private skill for next time; save only if I agree.",
} as const;
