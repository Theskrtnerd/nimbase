import { useContext, useState } from "react";
import { useNavigate, Link } from "react-router";
import { Check, ArrowUpRight } from "lucide-react";
import { Account } from "../session";
import { AccessFrame } from "../components/access-frame";
import { AgentChooser } from "../components/connect-dialog";
import { InviteEmails, sendInvites } from "../components/invite";
import { PromptCopy } from "../components/prompt-copy";
import { Button } from "../components/ui/button";
import { ChoiceCard } from "../components/ui/choice-card";
import { Card } from "../components/ui/card";
import { useAction } from "../lib/action";
import { useOnboarding } from "../lib/onboarding";
import { ago } from "../lib/api";
import { firstTaskPrompts } from "../lib/agent-setup";

function Team() {
  const navigate = useNavigate();
  const [emails, setEmails] = useState("");
  const [partial, setPartial] = useState(false);
  const action = useAction();
  return (
    <>
      <InviteEmails emails={emails} setEmails={setEmails} />
      {action.error && (
        <p role="alert" className="text-danger">
          {action.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          disabled={action.busy}
          onClick={() => navigate(partial ? "/people" : "/", { replace: true })}
        >
          {partial ? "Continue" : "Skip"}
        </Button>
        <Button
          variant="primary"
          disabled={action.busy || !emails.trim()}
          onClick={() =>
            action.run(async () => {
              const { unsent } = await sendInvites(emails);
              if (unsent.length) {
                setPartial(true);
                throw new Error(
                  "Couldn't email " +
                    unsent.join(", ") +
                    ". Copy their link in People.",
                );
              }
              navigate("/", { replace: true });
            })
          }
        >
          {action.busy ? "Sending…" : "Send invites"}
        </Button>
      </div>
    </>
  );
}
export function Welcome() {
  const session = useContext(Account)?.session;
  const navigate = useNavigate();
  const { data, error, retry } = useOnboarding();
  const [inviting, setInviting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [path, setPath] =
    useState<keyof typeof firstTaskPrompts>("Use a team skill");
  const connected = Boolean(data?.connected);
  const latest = data?.latestUse;
  return (
    <AccessFrame legal={session?.legal} wide>
      <div className="grid gap-2">
        <h1 className="text-title font-semibold">
          {inviting
            ? "Invite your team"
            : latest
              ? "Your agent loaded a skill"
              : connected
                ? "Try Nimbase on a real task"
                : "Connect your agent"}
        </h1>
        {!inviting && (
          <p className="text-ink-soft">
            {latest
              ? "Keep working in your agent. Your skills are here when you need to review or share them."
              : connected
                ? "Choose a starting point and paste the prompt into your agent."
                : "Use your skills where you already work. Choose your agent to get started."}
          </p>
        )}
      </div>
      {inviting ? (
        <Team />
      ) : (
        <>
          {latest && (
            <Card className="grid gap-2 p-4">
              <p role="status" className="flex items-center gap-2 font-medium">
                <Check className="text-success size-4 shrink-0" />
                Skill loaded
              </p>
              <p className="break-words">
                {latest.agent || "Your agent"} loaded{" "}
                <Link
                  className="font-mono underline"
                  to={"/skills/" + encodeURIComponent(latest.name)}
                >
                  {latest.name}
                </Link>
                .
              </p>
              <p className="text-label text-ink-faint">
                Latest recorded load · {ago(latest.usedAt)}. Continue in your
                agent to review the result.
              </p>
            </Card>
          )}
          {!connected || choosing ? (
            <>
              <AgentChooser />
              {connected && (
                <Button variant="bare" onClick={() => setChoosing(false)}>
                  Back to your task
                </Button>
              )}
            </>
          ) : (
            !latest && (
              <>
                <p
                  role="status"
                  className="text-label text-success flex items-center gap-2"
                >
                  <Check className="size-4" />
                  Agent connected
                </p>
                <ChoiceCard
                  aria-label="Start with"
                  value={path}
                  onValueChange={(value) =>
                    setPath(value as keyof typeof firstTaskPrompts)
                  }
                  options={Object.keys(firstTaskPrompts).map((title) => ({
                    title,
                  }))}
                />
                <Card className="grid gap-3 p-4">
                  <p className="text-ink-soft">{firstTaskPrompts[path]}</p>
                  <PromptCopy
                    prompt={firstTaskPrompts[path]}
                    label="Copy first-task prompt"
                    primary
                  />
                </Card>
                <p className="text-label text-ink-faint">
                  {path === "Try an example"
                    ? "Try the example in your agent. This trial does not save a skill or record a skill load."
                    : "Waiting for your agent to load a skill. You can leave this page and keep working."}
                </p>
              </>
            )
          )}
          {error && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-danger text-label">
                {error}
              </p>
              <Button variant="bare" onClick={retry}>
                Retry
              </Button>
            </div>
          )}
          <div className="border-line-soft flex flex-wrap items-center gap-2 border-t pt-4">
            <Button
              variant={latest ? "primary" : "bare"}
              onClick={() => navigate("/", { replace: true })}
            >
              {latest ? "View your skills" : "Explore Nimbase"}
              <ArrowUpRight />
            </Button>
            {connected && !choosing && (
              <Button variant="bare" onClick={() => setChoosing(true)}>
                Connect another agent
              </Button>
            )}
            {session?.workspace?.role === "admin" && (
              <Button variant="bare" onClick={() => setInviting(true)}>
                Invite your team
              </Button>
            )}
          </div>
        </>
      )}
    </AccessFrame>
  );
}
