import { LogOut, UserMinus } from "lucide-react";
import { PageHeader } from "../components/page-header";
import { z } from "zod";
import { Invite } from "../components/invite";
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
import { useState, useContext } from "react";
import { Account } from "../session";
import { people } from "../../shared/skills";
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
                </tbody>
              </Table>
            </Card>
          )}
        </TabsPanel>
        <TabsPanel value="Teams" className="pt-5">
          <Teams admin={admin} members={data ?? []} refresh={refresh} />
        </TabsPanel>
      </Tabs>
      {inviting && <Invite close={() => invite(false)} />}
    </>
  );
}
