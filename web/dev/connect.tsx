import { Puzzle } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "../components/ui/button";
import { ChoiceCard } from "../components/ui/choice-card";
import { CommandBlock } from "../components/ui/command-block";
import { Dialog, DialogContent, DialogFooter } from "../components/ui/dialog";
import { ClaudeLogo, CursorLogo, OpenAILogo } from "./agent-logos";
import Skills from "./skills";

const command =
  "claude mcp add --transport http nimbase https://skills.nimbase.ai/mcp";

const options = [
  {
    title: "Claude Code",
    description: "From your terminal",
    icon: <ClaudeLogo />,
  },
  {
    title: "Claude",
    description: "Web, desktop and mobile",
    icon: <ClaudeLogo />,
  },
  { title: "ChatGPT", description: "In your browser", icon: <OpenAILogo /> },
  { title: "Codex", description: "CLI and desktop", icon: <OpenAILogo /> },
  { title: "Cursor", description: "One click", icon: <CursorLogo /> },
  { title: "Other agent", description: "Any MCP client", icon: <Puzzle /> },
];

export default function Connect() {
  const navigate = useNavigate();
  const close = () => navigate("/preview/skills");
  return (
    <>
      <Skills />
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          title="Connect an agent"
          size="wide"
          className="top-30 translate-y-0"
        >
          <ChoiceCard
            aria-label="Agent"
            className="grid-cols-2 [&_button>svg]:size-4.5"
            options={options}
            defaultValue="Claude Code"
          />
          <CommandBlock command={command} />
          <DialogFooter className="justify-end">
            <Button onClick={close}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
