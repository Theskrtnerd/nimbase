import { PageHeader } from "../components/page-header";
import { useContext } from "react";
import { Account } from "../session";
import { people } from "../../shared/skills";
import { useResource } from "../lib/api";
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
  const { data, error } = useResource("people", people);
  return (
    <>
      <PageHeader>People</PageHeader>
      <div className="p-6">
        {error || (
          <Card>
            <Table className="table-fixed">
              <colgroup>
                <col className="w-66" />
                <col className="w-66" />

                <col className="w-28" />
              </colgroup>
              <thead>
                <TableHeaderRow>
                  {["Name", "Email", "Role"].map((label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ))}
                </TableHeaderRow>
              </thead>
              <tbody>
                {data?.map((p) => (
                  <TableRow key={p.email}>
                    <TableCell>
                      {p.name}
                      {p.email === account?.session.user?.email ? " (you)" : ""}
                    </TableCell>
                    <TableCell className="text-ink-faint">{p.email}</TableCell>

                    <TableCell>
                      {p.role === "admin" ? "Admin" : "Member"}
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
