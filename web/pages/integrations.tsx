import { z } from "zod";
import { Fragment, useContext, useEffect, useState } from "react";
import { Account } from "../session";
import { PageHeader } from "../components/page-header";
import { GitHubMark } from "../components/ui/github-mark";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Dialog, DialogContent, DialogFooter } from "../components/ui/dialog";
import {
  Table,
  TableHead,
  TableHeaderRow,
  TableRow,
  TableCell,
} from "../components/ui/table";
import { ago, request, useResource } from "../lib/api";
import { useAction } from "../lib/action";
import { repoProblems } from "../../shared/skills";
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
        problems: repoProblems,
        warnings: z.array(z.string()).default([]),
      }),
    ),
  }),
);
export function Integrations() {
  const session = useContext(Account)?.session;
  if (!session?.githubEnabled || session.workspace?.role !== "admin")
    return <PageHeader>Page not found</PageHeader>;
  return (
    <>
      <PageHeader>Integrations</PageHeader>
      <GitHubAccounts />
    </>
  );
}
function InstallLink({
  children,
  primary = false,
}: {
  children: string;
  primary?: boolean;
}) {
  return (
    <Button variant={primary ? "primary" : "default"} asChild>
      <a href="/api/github/install">{children}</a>
    </Button>
  );
}
function GitHubAccounts() {
  const [revision, refresh] = useState(0);
  const { data, error } = useResource("github/repos", installations, revision);
  const [selected, select] = useState<{
    id: string;
    name: string;
    count: number;
  }>();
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
    <section className="grid max-w-200 gap-4 p-6">
      {data?.length === 0 && (
        <Card className="flex items-center gap-3 p-4">
          <GitHubMark large />
          <div className="flex-1">
            <h2 className="font-semibold">GitHub</h2>
            <p className="text-ink-faint">Keep skills in a GitHub repo</p>
          </div>
          <InstallLink primary>Connect GitHub</InstallLink>
        </Card>
      )}
      {!!data?.length && (
        <div className="flex items-center justify-between">
          <h2 className="text-lead font-semibold">GitHub</h2>
          <InstallLink>Add account</InstallLink>
        </div>
      )}
      {data?.map((i) => (
        <Card key={i.installationId} className="overflow-x-auto">
          <header className="flex items-center gap-3 p-4">
            <GitHubMark large />
            <span className="flex-1 font-semibold">{i.account}</span>
            <InstallLink>Choose repos</InstallLink>
          </header>
          <Table>
            <thead>
              <TableHeaderRow>
                {["Repo", "Skills", "Status", ""].map((label) => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableHeaderRow>
            </thead>
            <tbody>
              {[...i.repos]
                .sort((a, b) => Number(!!b.id) - Number(!!a.id))
                .map((r) => (
                  <Fragment key={r.repoId}>
                    <TableRow>
                      <TableCell
                        className={
                          r.id ? "font-mono" : "text-ink-faint font-mono"
                        }
                      >
                        {r.fullName}
                      </TableCell>
                      <TableCell>{r.id ? r.skillCount : "–"}</TableCell>
                      <TableCell
                        className={r.problems.length ? "" : "text-ink-faint"}
                      >
                        {!r.id
                          ? "Not connected"
                          : r.problems.length
                            ? r.problems.length +
                              (r.problems.length === 1
                                ? " folder skipped"
                                : " folders skipped")
                            : r.syncedAt
                              ? "Synced " + ago(r.syncedAt)
                              : "–"}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {r.id ? (
                          <>
                            <Button
                              variant="bare"
                              disabled={action.busy}
                              onClick={() =>
                                change("/" + r.id + "/sync", "POST")
                              }
                            >
                              Sync now
                            </Button>
                            <Button
                              variant="bare"
                              disabled={action.busy}
                              onClick={() =>
                                select({
                                  id: r.id!,
                                  name: r.fullName,
                                  count: r.skillCount,
                                })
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
                      </TableCell>
                    </TableRow>
                    {!!r.warnings.length && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-ink-soft py-2">
                          {r.warnings.map((warning) => (
                            <p key={warning}>{warning}</p>
                          ))}
                        </TableCell>
                      </TableRow>
                    )}
                    {!!r.problems.length && (
                      <TableRow>
                        <TableCell colSpan={4} className="pb-3">
                          <dl className="rounded-control bg-sub grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 p-3">
                            {r.problems.map(({ folder, reason }, index) => (
                              <Fragment key={index}>
                                <dt className="font-mono">{folder}</dt>
                                <dd className="text-ink-soft">{reason}</dd>
                              </Fragment>
                            ))}
                          </dl>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
            </tbody>
          </Table>
        </Card>
      ))}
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
          <p>
            Its {selected?.count ? selected.count + " " : ""}
            {selected?.count === 1 ? "skill stays" : "skills stay"} in Nimbase
            and {selected?.count === 1 ? "becomes" : "become"} editable here.
          </p>
          <DialogFooter className="justify-end gap-2">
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
