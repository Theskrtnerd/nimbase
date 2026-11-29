import { PageHeader } from "../components/page-header";
import { useState } from "react";
import { useNavigate, Link } from "react-router";
import { skillList } from "../../shared/skills";
import { ago, useResource } from "../lib/api";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import {
  Table,
  TableHead,
  TableHeaderRow,
  TableRow,
  TableCell,
} from "../components/ui/table";
import { SkillEditor } from "../components/skill-editor";
export function AllSkills({
  mine = false,
  shared = false,
}: {
  shared?: boolean;
  mine?: boolean;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const { data, error } = useResource(
    shared ? "skills?shared=me" : mine ? "skills?created=me" : "skills",
    skillList,
  );
  return (
    <>
      <PageHeader
        actions={
          !shared && (
            <Button variant="primary" onClick={() => setEditing(true)}>
              New skill
            </Button>
          )
        }
      >
        {shared ? "Shared with me" : mine ? "Created by me" : "All skills"}
      </PageHeader>
      <div className="p-6">
        {error ||
          (data && (
            <Card>
              {data.length ? (
                <Table className="table-fixed">
                  <colgroup>
                    <col className="w-56 max-lg:w-44" />
                    <col />
                    <col className="w-40 max-lg:hidden" />
                    <col className="w-20" />
                    <col className="w-56 max-lg:hidden" />
                  </colgroup>
                  <thead>
                    <TableHeaderRow>
                      {[
                        "Name",
                        "Description",
                        "Shared with",
                        "Version",
                        "Last change",
                      ].map((label) => (
                        <TableHead
                          key={label}
                          className={
                            label === "Last change" || label === "Shared with"
                              ? "max-lg:hidden"
                              : undefined
                          }
                        >
                          {label}
                        </TableHead>
                      ))}
                    </TableHeaderRow>
                  </thead>
                  <tbody>
                    {data.map((row) => (
                      <TableRow
                        key={row.name}
                        className="hover:bg-sub relative"
                      >
                        <TableCell className="truncate font-mono">
                          <Link
                            className="after:absolute after:inset-0"
                            to={"/skills/" + row.name}
                          >
                            {row.name}
                          </Link>
                        </TableCell>
                        <TableCell className="truncate">
                          {row.description}
                        </TableCell>
                        <TableCell className="max-lg:hidden">
                          {row.sharedWith?.workspace
                            ? "Everyone"
                            : [
                                row.sharedWith?.teams &&
                                  row.sharedWith.teams +
                                    (row.sharedWith.teams === 1
                                      ? " team"
                                      : " teams"),
                                row.sharedWith?.people &&
                                  row.sharedWith.people +
                                    (row.sharedWith.people === 1
                                      ? " person"
                                      : " people"),
                              ]
                                .filter(Boolean)
                                .join(", ") || "Only you"}
                        </TableCell>
                        <TableCell className="font-mono">
                          v{row.version}
                        </TableCell>
                        <TableCell className="text-label text-ink-faint truncate max-lg:hidden">
                          {ago(row.createdAt)} ·{" "}
                          {row.authorAgent
                            ? `${row.authorName.trim().split(/\s+/)[0]}'s agent`
                            : row.authorName}
                        </TableCell>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <p className="p-3">
                  {shared
                    ? "Nothing has been shared with you yet."
                    : "No skills yet."}
                </p>
              )}
            </Card>
          ))}
      </div>
      {editing && (
        <SkillEditor
          close={() => setEditing(false)}
          saved={(s) => navigate("/skills/" + s.name)}
        />
      )}
    </>
  );
}
