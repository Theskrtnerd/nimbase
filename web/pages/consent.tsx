import { useContext, useEffect, useState } from "react";
import { z } from "zod";
import { Account } from "../session";
import { request, useResource } from "../lib/api";
import { consentDetails, workspace } from "../../shared/skills";
import { AccessFrame } from "../components/access-frame";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ChoiceCard } from "../components/ui/choice-card";
export function ResumeAuthorization() {
  useEffect(() => {
    location.replace("/api/auth/oauth2/authorize" + location.search);
  }, []);
  return null;
}
export function Consent() {
  const account = useContext(Account);
  const session = account?.session;
  const { data, error } = useResource(
    "consent" + location.search,
    consentDetails,
  );
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("Personal Org");
  const [joinTeam, setJoinTeam] = useState(Boolean(session?.offer));
  async function decide(accept: boolean) {
    setBusy(true);
    setFailure("");
    try {
      if (accept && !session?.workspace) {
        try {
          const created = await request(
            joinTeam && session?.offer ? "workspaces/join" : "workspaces",
            workspace,
            "POST",
            joinTeam && session?.offer
              ? { id: session.offer.id }
              : { name: name.trim() },
          );
          account?.setWorkspace(created);
        } catch (error) {
          await account?.refresh().catch(() => undefined);
          throw error;
        }
      }
      const { url } = await request(
        "auth/oauth2/consent",
        z.object({ url: z.url() }),
        "POST",
        { accept, oauth_query: location.search.slice(1) },
      );
      location.assign(url);
    } catch (e) {
      setFailure((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <AccessFrame legal={session?.legal}>
      {data && (
        <>
          <h1 className="text-title font-semibold">Connect {data.name}</h1>
          {session?.workspace ? (
            <p>
              {data.name} will be able to read and change your skills in{" "}
              {session.workspace.name}.
            </p>
          ) : (
            <>
              <p>
                Choose where to keep your skills, then return to your agent.
              </p>
              {session?.offer && (
                <ChoiceCard
                  aria-label="Workspace"
                  disabled={busy}
                  value={
                    joinTeam
                      ? "Join " + session.offer.name
                      : "Create my own workspace"
                  }
                  onValueChange={(value) =>
                    setJoinTeam(value !== "Create my own workspace")
                  }
                  options={[
                    { title: "Join " + session.offer.name },
                    { title: "Create my own workspace" },
                  ]}
                />
              )}
              {!joinTeam && (
                <div className="grid gap-2">
                  <label htmlFor="workspace-name">Workspace name</label>
                  <Input
                    id="workspace-name"
                    placeholder="Personal Org"
                    maxLength={60}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    disabled={busy}
                  />
                </div>
              )}
              <p>
                {data.name} will be able to read and change the skills you can
                access. New skills are private to you and workspace admins until
                you share them.
              </p>
            </>
          )}
          <p className="text-caption text-ink-faint">Returns to {data.host}</p>
          <Button
            variant="primary"
            disabled={
              busy || (!session?.workspace && !joinTeam && !name.trim())
            }
            onClick={() => void decide(true)}
          >
            {busy ? "Connecting…" : "Allow"}
          </Button>
          <Button disabled={busy} onClick={() => void decide(false)}>
            Cancel
          </Button>
        </>
      )}
      {(error || failure) && <p role="alert">{error || failure}</p>}
    </AccessFrame>
  );
}
