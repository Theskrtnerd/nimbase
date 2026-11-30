import { Copy, Send, X, LogOut, UserMinus } from "lucide-react";
import { PageHeader } from "../components/page-header";
import { z } from "zod";
import { Invite, deliveryError } from "../components/invite";
import { Teams } from "../components/teams";
import {
  Menu,
  MenuTrigger,
  MenuContent,
  MenuCheckboxItem,
  MenuItem,
  MenuSeparator,
} from "../components/ui/menu";
import { Tabs, TabsList, TabsTrigger, TabsPanel } from "../components/ui/tabs";
import { Button } from "../components/ui/button";
import { useAction } from "../lib/action";
import { useState, useContext, useEffect } from "react";
import { Account } from "../session";
import { invites, inviteResult, people } from "../../shared/skills";
import { request, useResource } from "../lib/api";
import { Card } from "../components/ui/card";

import {
  Table,
  TableHead,
  TableHeaderRow,
  TableCell,
  TableRow,
} from "../components/ui/table";
export function People() {
  const account = useContext(Account);
  const [revision, reload] = useState(0);
  const refresh = () => reload((v) => v + 1);
  const [inviting, invite] = useState(false);
  const admin = account?.session.workspace?.role === "admin";
  const action = useAction();
  function change(id: string, role?: "admin" | "member") {
    return action.run(async () => {
      await request(
        "people/" + id,
        z.unknown(),
        role ? "PATCH" : "DELETE",
        role ? { role } : undefined,
      );
      if (id === account?.session.user?.id) {
        if (!role) {
          window.location.assign("/");
          return;
        }
        if (account.session.workspace)
          account.setWorkspace({ ...account.session.workspace, role });
      }
      refresh();
    });
  }
  const { data, error } = useResource("people", people, revision);
  return (
    <>
      <PageHeader
        actions={
          admin && (
            <Button variant="primary" onClick={() => invite(true)}>
              Invite
            </Button>
          )
        }
      >
        People
      </PageHeader>
      <Tabs defaultValue="Members" className="px-6 pt-4 pb-6">
        <TabsList>
          {["Members", "Teams"].map((t) => (
            <TabsTrigger key={t} value={t}>
              {t}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsPanel value="Members" className="pt-5">
          {action.error && (
            <p role="alert" className="text-danger">
              {action.error}
            </p>
          )}
          {error || (
            <Card>
              <Table className="table-fixed">
                <colgroup>
                  <col className="w-66" />
                  <col className="w-66" />

                  <col />
                  <col className="w-28" />
                </colgroup>
                <thead>
                  <TableHeaderRow>
                    {["Name", "Email", "Teams", "Role"].map((label) => (
                      <TableHead key={label}>{label}</TableHead>
                    ))}
                  </TableHeaderRow>
                </thead>
                <tbody>
                  {data?.map((p) => (
                    <TableRow key={p.email}>
                      <TableCell>
                        {p.name}
                        {p.email === account?.session.user?.email
                          ? " (you)"
                          : ""}
                      </TableCell>
                      <TableCell className="text-ink-faint">
                        {p.email}
                      </TableCell>

                      <TableCell>{p.teams?.join(", ")}</TableCell>
                      <TableCell>
                        {admin && p.id ? (
                          <Menu>
                            <MenuTrigger disabled={action.busy}>
                              {p.role === "admin" ? "Admin" : "Member"}
                            </MenuTrigger>
                            <MenuContent align="end">
                              {(["admin", "member"] as const).map((role) => (
                                <MenuCheckboxItem
                                  key={role}
                                  checked={p.role === role}
                                  onSelect={() => change(p.id!, role)}
                                >
                                  {role === "admin" ? "Admin" : "Member"}
                                </MenuCheckboxItem>
                              ))}
                              <MenuSeparator />
                              <MenuItem danger onSelect={() => change(p.id!)}>
                                {p.id === account?.session.user?.id ? (
                                  <LogOut />
                                ) : (
                                  <UserMinus />
                                )}
                                {p.id === account?.session.user?.id
                                  ? "Leave workspace"
                                  : "Remove from workspace"}
                              </MenuItem>
                            </MenuContent>
                          </Menu>
                        ) : p.role === "admin" ? (
                          "Admin"
                        ) : (
                          "Member"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {admin && (
                    <PendingInvites revision={revision} refresh={refresh} />
                  )}
                </tbody>
              </Table>
            </Card>
          )}
        </TabsPanel>
        <TabsPanel value="Teams" className="pt-5">
          <Teams admin={admin} members={data ?? []} refresh={refresh} />
        </TabsPanel>
      </Tabs>
      {inviting && <Invite refresh={refresh} close={() => invite(false)} />}
    </>
  );
}

function PendingInvites({
  revision,
  refresh,
}: {
  revision: number;
  refresh: () => void;
}) {
  const { data, error } = useResource("invites", invites, revision);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const next = Math.min(
      ...(data?.invites ?? [])
        .map((row) => Date.parse(row.expiresAt))
        .filter((expiry) => expiry > now),
    );
    if (Number.isFinite(next)) {
      const timer = window.setTimeout(
        () => setNow(Date.now()),
        Math.max(0, next - Date.now()),
      );
      return () => window.clearTimeout(timer);
    }
  }, [data, now]);
  const action = useAction();
  return (
    <>
      {(error || action.error) && (
        <TableRow>
          <TableCell colSpan={4}>
            <span role="alert" className="text-danger">
              {error || action.error}
            </span>
          </TableCell>
        </TableRow>
      )}
      {data?.invites.map((row) => {
        const path = "invites/" + row.id;
        return (
          <TableRow key={row.id}>
            <TableCell />
            <TableCell className="text-ink-faint">{row.email}</TableCell>
            <TableCell />
            <TableCell>
              <Menu>
                <MenuTrigger disabled={action.busy}>
                  {Date.parse(row.expiresAt) <= now ? "Expired" : "Invited"}
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem
                    onSelect={() =>
                      action.run(async () => {
                        const { unsent } = await request(
                          path + "/send",
                          inviteResult,
                          "POST",
                        );
                        refresh();
                        if (unsent.length)
                          throw new Error(deliveryError(unsent));
                      })
                    }
                  >
                    <Send />
                    Resend invite
                  </MenuItem>
                  <MenuItem
                    onSelect={() =>
                      action.run(() =>
                        navigator.clipboard.writeText(
                          location.origin + "/join/" + row.token,
                        ),
                      )
                    }
                  >
                    <Copy />
                    Copy link
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    onSelect={() =>
                      action.run(async () => {
                        await request(path, z.unknown(), "DELETE");
                        refresh();
                      })
                    }
                  >
                    <X />
                    Cancel invite
                  </MenuItem>
                </MenuContent>
              </Menu>
            </TableCell>
          </TableRow>
        );
      })}
    </>
  );
}
