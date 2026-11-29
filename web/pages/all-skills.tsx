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
export function AllSkills({ mine = false }: { mine?: boolean }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const { data, error } = useResource(
    mine ? "skills?created=me" : "skills",
    skillList,
  );
  return (
    <>
      <header className="border-line-soft flex h-12 items-center justify-between border-b px-6">
        <h1 className="text-lead font-medium">
          {mine ? "Created by me" : "All skills"}
        </h1>
        <Button variant="primary" onClick={() => setEditing(true)}>
          New skill
        </Button>
      </header>
      <div className="p-6">
        {error ||
          (data && (
            <Card>
              {data.length ? (
                <Table className="table-fixed">
                  <colgroup>
                    <col className="w-56" />
                    <col />
                    <col className="w-20" />
                    <col className="w-56" />
                  </colgroup>
                  <thead>
                    <TableHeaderRow>
                      {["Name", "Description", "Version", "Last change"].map(
                        (label) => (
                          <TableHead key={label}>{label}</TableHead>
                        ),
                      )}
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
                        <TableCell className="font-mono">
                          v{row.version}
                        </TableCell>
                        <TableCell className="text-label text-ink-faint truncate">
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
                <p className="p-3">No skills yet.</p>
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
