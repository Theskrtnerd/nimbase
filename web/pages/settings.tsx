import { z } from "zod";
import { ago, request, useResource } from "../lib/api";
import { useAction } from "../lib/action";
import { Card } from "../components/ui/card";
import { ListRow } from "../components/ui/list-row";
import { Dialog, DialogFooter, DialogContent } from "../components/ui/dialog";
import { PageHeader } from "../components/page-header";
import { useContext, useEffect, useState } from "react";
import { Account } from "../session";
import { workspace } from "../../shared/skills";
import { Input } from "../components/ui/input";
import { Button } from "../components/ui/button";
export function Settings() {
  const account = useContext(Account)!;
  const ws = account.session.workspace!;
  const [name, setName] = useState(ws.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeader>Settings</PageHeader>
      <form
        className="grid max-w-md justify-items-start gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (ws.role !== "admin") return;
          setBusy(true);
          try {
            const saved = await request("workspace", workspace, "PATCH", {
              name,
            });
            account.setWorkspace(saved);
            setName(saved.name);
            setError("");
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="grid w-full gap-2">
          Workspace name
          <Input
            maxLength={60}
            value={name}
            readOnly={ws.role !== "admin"}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {ws.role === "admin" && (
          <Button type="submit" disabled={busy}>
            Save
          </Button>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
      {ws.role === "admin" && account.session.githubEnabled && (
        <GitHubSettings />
      )}
    </>
  );
}

const installations = z.array(
  z.object({
    installationId: z.string(),
    account: z.string(),
    repos: z.array(
      z.object({
        id: z.string().nullable(),
        repoId: z.string(),
        fullName: z.string(),
        skillCount: z.number(),
        syncedAt: z.string().nullable(),
        problems: z.string().nullable(),
      }),
    ),
  }),
);
function GitHubSettings() {
  const [revision, refresh] = useState(0);
  const { data, error } = useResource("github/repos", installations, revision);
  const [selected, select] = useState<{ id: string; name: string }>();
  const [message] = useState(() => {
    const flag = new URLSearchParams(window.location.search).get("github");
    return !flag
      ? ""
      : flag === "pending"
        ? "Approval pending."
        : flag === "connected"
          ? "GitHub connected."
          : "GitHub connection failed.";
  });
  const action = useAction();
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("github")) return;
    url.searchParams.delete("github");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  function change(path: string, method: string, body?: unknown) {
    void action.run(async () => {
      await request("github/repos" + path, z.unknown(), method, body);
      select(undefined);
      refresh((v) => v + 1);
    });
  }
  return (
    <section className="grid max-w-2xl gap-3 px-6">
      <h2>GitHub</h2>
      {data?.map((i) => (
        <div key={i.installationId}>
          <h3 className="text-caption text-ink-faint">{i.account}</h3>
          <Card>
            {i.repos.map((r) => (
              <div key={r.repoId}>
                <ListRow
                  title={r.fullName}
                  meta={
                    r.id &&
                    [
                      r.skillCount +
                        " " +
                        (r.skillCount === 1 ? "skill" : "skills"),
                      r.syncedAt && "Synced " + ago(r.syncedAt),
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  }
                  trailing={
                    <>
                      {r.id ? (
                        <>
                          <Button
                            disabled={action.busy}
                            onClick={() => change("/" + r.id + "/sync", "POST")}
                          >
                            Sync now
                          </Button>
                          <Button
                            disabled={action.busy}
                            onClick={() =>
                              select({ id: r.id!, name: r.fullName })
                            }
                          >
                            Disconnect
                          </Button>
                        </>
                      ) : (
                        <Button
                          disabled={action.busy}
                          onClick={() =>
                            change("", "POST", {
                              installationId: i.installationId,
                              repoId: r.repoId,
                            })
                          }
                        >
                          Connect
                        </Button>
                      )}
                    </>
                  }
                />
                {r.problems && (
                  <p className="text-caption text-ink-faint px-2 whitespace-pre-line">
                    {r.problems}
                  </p>
                )}
              </div>
            ))}
          </Card>
        </div>
      ))}
      {data && (
        <Button asChild>
          <a href="/api/github/install">
            {data.length ? "Choose repos on GitHub" : "Connect GitHub"}
          </a>
        </Button>
      )}
      {(action.error || error || message) && (
        <p role="status">{action.error || error || message}</p>
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) select(undefined);
        }}
      >
        <DialogContent title={"Disconnect " + selected?.name + "?"}>
          <p>Its skills stay in Nimbase and can be edited here.</p>
          <DialogFooter>
            <Button onClick={() => select(undefined)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={action.busy}
              onClick={() => change("/" + selected!.id, "DELETE")}
            >
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
