import { ImportSkill } from "../components/import-skill";
import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { agents, skillList } from "../../shared/skills";
import { Account } from "../session";
import { AccessFrame, setupSteps } from "../components/access-frame";
import { AgentChooser } from "../components/connect-dialog";
import { InviteEmails, sendInvites } from "../components/invite";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ListRow } from "../components/ui/list-row";
import { CommandBlock } from "../components/ui/command-block";
import { useAction } from "../lib/action";
import { useResource } from "../lib/api";

function usePollRevision() {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    const timer = window.setInterval(refresh, 2000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return revision;
}
function Agent({ next }: { next: (connected: boolean) => void }) {
  const { data } = useResource("agents", agents, usePollRevision());
  const latest = data?.[0];
  return (
    <>
      <AgentChooser responsive />
      <div className="flex items-center justify-end gap-3">
        {latest && (
          <p role="status" className="mr-auto">
            {latest.name} connected
          </p>
        )}
        <Button
          variant={latest ? "primary" : "default"}
          onClick={() => next(Boolean(latest))}
        >
          {latest ? "Continue" : "Skip"}
        </Button>
      </div>
    </>
  );
}
function Skills({ next }: { next: () => void }) {
  const account = useContext(Account);
  const [importing, setImporting] = useState(false),
    [message, saved] = useState("");
  const { data } = useResource(
    "skills?created=me",
    skillList,
    usePollRevision(),
  );
  return (
    <>
      <div className="grid gap-2">
        <Button onClick={() => setImporting(true)}>Import from GitHub</Button>
        {importing && (
          <ImportSkill saved={saved} close={() => setImporting(false)} />
        )}{" "}
        {message && <p role="status">{message}</p>}
        {account?.session.githubEnabled &&
          account.session.workspace?.role === "admin" && (
            <Button asChild>
              <a href="/integrations">Connect a repo</a>
            </Button>
          )}
        <span>Ask your agent</span>
        <CommandBlock
          wrap
          prompt={false}
          command="Save my skills to Nimbase and let the whole workspace use them."
        />
      </div>
      {Boolean(data?.length) && (
        <Card>
          {data?.map((skill) => (
            <ListRow
              key={skill.name}
              title={<span className="font-mono break-all">{skill.name}</span>}
              meta={<p className="truncate">{skill.description}</p>}
            />
          ))}
        </Card>
      )}
      <Button
        className="justify-self-end"
        variant={data?.length ? "primary" : "default"}
        onClick={next}
      >
        {data?.length ? "Continue" : "Skip"}
      </Button>
    </>
  );
}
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
  const admin = session?.workspace?.role === "admin";
  const navigate = useNavigate();
  const [step, setStep] = useState<"Agent" | "Skills" | "Team">("Agent");
  const headings = {
    Agent: "Connect your agent",
    Skills: "Add your skills",
    Team: "Invite your team",
  };
  return (
    <AccessFrame
      legal={session?.legal}
      wide
      steps={admin ? setupSteps : undefined}
      current={step}
    >
      <h1 className="text-title font-semibold">{headings[step]}</h1>
      {step === "Agent" ? (
        <Agent
          next={(connected) =>
            admin
              ? setStep(connected ? "Skills" : "Team")
              : navigate("/", { replace: true })
          }
        />
      ) : step === "Skills" ? (
        <Skills next={() => setStep("Team")} />
      ) : (
        <Team />
      )}
    </AccessFrame>
  );
}
