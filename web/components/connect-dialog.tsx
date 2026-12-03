import { createContext, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { agents } from "../../shared/skills";
import { request } from "../lib/api";
import { AgentLogo } from "./agent-logos";
import { Button } from "./ui/button";
import { CommandBlock } from "./ui/command-block";
import { Dialog, DialogContent, DialogFooter } from "./ui/dialog";

export const ConnectAgent = createContext<(() => void) | null>(null);

const options = [
  ["Claude", "Web, desktop and mobile"],
  ["Cursor", "Connect from your editor"],
  ["ChatGPT", "In your browser"],
  ["Claude Code", "From your terminal"],
  ["Codex", "CLI and desktop"],
  ["Other agent", "Any MCP client"],
] as const;
type Agent = (typeof options)[number][0];

function ConnectionStatus() {
  const [connected, setConnected] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    const started = Date.now();
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await request("agents", agents);
        if (!active) return;
        setError(false);
        const latest = data.find(
          (agent) => Date.parse(agent.lastUsedAt) >= started,
        );
        if (latest) setConnected(latest.name);
      } catch {
        if (active) setError(true);
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <p role="status" className="text-label text-ink-soft">
      {connected
        ? connected + " connected"
        : error
          ? "Can't check the connection. Retrying…"
          : "Waiting for agent activity…"}
    </p>
  );
}

function AgentSetup({ agent }: { agent: Agent }) {
  const address = window.location.origin + "/mcp";
  const commands: Partial<Record<Agent, string>> = {
    "Claude Code":
      "claude mcp add --scope user --transport http nimbase " + address,
    Codex: "codex mcp add nimbase --url " + address,
  };
  const links: Partial<Record<Agent, [string, string]>> = {
    Claude: [
      "Add to Claude",
      "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Nimbase&connectorUrl=" +
        encodeURIComponent(address),
    ],
    ChatGPT: ["Open ChatGPT", "https://chatgpt.com/plugins"],
    Cursor: [
      "Add to Cursor",
      "cursor://anysphere.cursor-deeplink/mcp/install?name=nimbase&config=" +
        encodeURIComponent(btoa(JSON.stringify({ url: address }))),
    ],
  };
  const link = links[agent];
  const guidance: Record<Agent, string> = {
    Claude:
      "Confirm the prefilled connector in Claude, then connect and approve access to Nimbase.",
    Cursor: "Confirm the installation in Cursor, then sign in to Nimbase.",
    ChatGPT:
      "Open Plugins, choose Add, then Add custom MCP server. Paste this address and create the plugin. In a new chat, type @ and pick Nimbase.",
    "Claude Code":
      "Run this command once. Then open Claude Code, type /mcp, choose Nimbase and sign in.",
    Codex:
      "Run these commands to add Nimbase and approve access in your browser.",
    "Other agent": "Add this address as a remote MCP server, then sign in.",
  };
  const direct = agent === "Claude" || agent === "Cursor";
  return (
    <>
      <h2
        className="flex items-center gap-2 font-medium [&_svg]:size-5"
        tabIndex={-1}
        ref={(node) => node?.focus()}
      >
        <AgentLogo name={agent} />
        Connect {agent}
      </h2>
      <p className="text-ink-soft">{guidance[agent]}</p>
      {link && (
        <Button
          variant="primary"
          className="self-start"
          onClick={() =>
            window.open(
              link[1],
              agent === "Cursor" ? "_self" : "_blank",
              "noopener",
            )
          }
        >
          {link[0]}
        </Button>
      )}
      {direct ? (
        <details className="text-label text-ink-soft">
          <summary className="cursor-pointer">Connection help</summary>
          <div className="mt-3 grid gap-3">
            <p>
              {agent === "Claude"
                ? "In Claude, open Customize → Connectors → Add custom connector. Claude needs a publicly reachable HTTPS address."
                : "If Cursor didn't open, add a remote MCP server in Cursor settings."}
            </p>
            <CommandBlock command={address} prompt={false} />
          </div>
        </details>
      ) : (
        <CommandBlock
          command={commands[agent] ?? address}
          prompt={Boolean(commands[agent])}
          wrap={Boolean(commands[agent])}
        />
      )}
      {agent === "Codex" && <CommandBlock command="codex mcp login nimbase" />}
      <p className="text-label text-ink-soft">
        After connecting, ask your agent to find your Nimbase skills.
      </p>
    </>
  );
}

export function AgentChooser({ responsive = false }: { responsive?: boolean }) {
  const [agent, setAgent] = useState<Agent>();
  return agent ? (
    <>
      <AgentSetup key={agent} agent={agent} />
      <Button
        variant="bare"
        className="self-start"
        onClick={() => setAgent(undefined)}
      >
        <ArrowLeft /> Back
      </Button>
    </>
  ) : (
    <div
      className={
        "grid gap-3 " +
        (responsive ? "sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2")
      }
    >
      {options.map(([name, description]) => (
        <Button
          key={name}
          className="h-auto justify-start gap-3 px-4 py-3 text-left [&_svg]:size-4.5"
          onClick={() => setAgent(name)}
        >
          <AgentLogo name={name} />
          <span>
            <span className="block">{name}</span>{" "}
            <span className="text-label text-ink-faint font-normal">
              {description}
            </span>
          </span>
        </Button>
      ))}
    </div>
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
      <DialogContent
        title="Connect AI"
        size="wide"
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <AgentChooser />
        <DialogFooter className="gap-3">
          <ConnectionStatus />
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
