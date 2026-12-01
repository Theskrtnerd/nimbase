import { useState } from "react";
import { AgentLogo } from "./agent-logos";
import { Button } from "./ui/button";
import { ChoiceCard } from "./ui/choice-card";
import { CommandBlock } from "./ui/command-block";
import { Dialog, DialogContent, DialogFooter } from "./ui/dialog";

const options = [
  ["Claude Code", "From your terminal"],
  ["Claude", "Web, desktop and mobile"],
  ["ChatGPT", "In your browser"],
  ["Codex", "CLI and desktop"],
  ["Cursor", "One click"],
  ["Other agent", "Any MCP client"],
].map(([title, description]) => ({
  title,
  description,
  icon: <AgentLogo name={title} />,
}));

export function AgentChooser({ responsive = false }: { responsive?: boolean }) {
  const [agent, setAgent] = useState("Claude Code");
  const address = window.location.origin + "/mcp";
  const commands: Record<string, string> = {
    "Claude Code":
      "claude mcp add --scope user --transport http nimbase " + address,
    Codex: "codex mcp add nimbase --url " + address,
  };
  const links: Record<string, [string, string]> = {
    Claude: [
      "Add to Claude",
      "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Nimbase&connectorUrl=" +
        encodeURIComponent(address),
    ],
    ChatGPT: ["Open ChatGPT", "https://chatgpt.com/plugins"],
  };
  const guidance = {
    "Claude Code": (
      <>
        Then run <code className="font-mono">/mcp</code> in Claude Code and sign
        in.
      </>
    ),
    Claude: "Or in Claude, open Plugins, then Add, then Add custom connector.",
    ChatGPT:
      "Click Add, then Add custom MCP server. Paste this address and create it as a plugin. In a new chat, type @ and pick Nimbase.",
    Codex: (
      <>
        Then run <code className="font-mono">codex mcp login nimbase</code>.
      </>
    ),
    "Other agent": "Add this address as a remote MCP server.",
  };
  return (
    <>
      <ChoiceCard
        aria-label="Agent"
        className={
          (responsive ? "sm:grid-cols-2" : "grid-cols-2") +
          " [&_button>svg]:size-4.5"
        }
        options={options}
        value={agent}
        onValueChange={setAgent}
      />
      {agent === "Cursor" ? (
        <>
          <Button
            className="self-start"
            onClick={() =>
              window.open(
                "cursor://anysphere.cursor-deeplink/mcp/install?name=nimbase&config=" +
                  encodeURIComponent(btoa(JSON.stringify({ url: address }))),
                "_self",
              )
            }
          >
            Add to Cursor
          </Button>
          <CommandBlock command={address} prompt={false} />
        </>
      ) : (
        <>
          {links[agent] && (
            <Button
              className="self-start"
              onClick={() => window.open(links[agent][1], "_blank", "noopener")}
            >
              {links[agent][0]}
            </Button>
          )}
          <CommandBlock
            key={agent}
            command={commands[agent] ?? address}
            prompt={Boolean(commands[agent])}
            wrap={Boolean(commands[agent])}
          />
          <p className="text-label text-ink-soft">
            {guidance[agent as keyof typeof guidance]}
          </p>
        </>
      )}
    </>
  );
}
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent title="Connect an agent" size="wide">
        <AgentChooser />
        <DialogFooter className="justify-end">
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
