import { UsageCells, UsesHeader, sortedUses } from "./usage";
import { Input } from "../components/ui/input";
import { ImportSkill, uploadSkill } from "../components/import-skill";
import {
  Menu,
  MenuTrigger,
  MenuSeparator,
  MenuItem,
  MenuContent,
} from "../components/ui/menu";
import { Account } from "../session";
import { GitHubMark } from "../components/ui/github-mark";
import { useContext, useRef } from "react";
import type { z } from "zod";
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
function audience(row: z.infer<typeof skillList>[number]) {
  if (row.offStack) return "In " + row.offStack + " · off";
  const sharing = row.sharedWith;
  const grants = sharing?.workspace
    ? "Everyone"
    : [
        sharing?.teams &&
          sharing.teams + (sharing.teams === 1 ? " team" : " teams"),
        sharing?.people &&
          sharing.people + (sharing.people === 1 ? " person" : " people"),
      ]
        .filter(Boolean)
        .join(", ");
  if (sharing?.link) return grants ? grants + ", link" : "Anyone with the link";
  return grants || (row.createdByMe ? "Only you" : "Not shared");
}
export function AllSkills({
  mine = false,
  shared = false,
}: {
  shared?: boolean;
  mine?: boolean;
}) {
  const [direction, sort] = useState(0);
  const [importing, setImporting] = useState(false),
    [revision, refresh] = useState(0),
    [message, setMessage] = useState("");
  const session = useContext(Account)?.session;
  const picker = useRef<HTMLInputElement>(null);
  function saved(text: string) {
    setMessage(text);
    refresh((v) => v + 1);
  }
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const { data, error } = useResource(
    shared ? "skills?shared=me" : mine ? "skills?created=me" : "skills",
    skillList,
    revision,
  );
  return (
    <>
      <PageHeader
        actions={
          !shared && (
            <Menu>
              <MenuTrigger asChild>
                <Button variant="primary">New skill</Button>
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => setEditing(true)}>
                  Write a skill
                </MenuItem>
                <MenuItem onSelect={() => picker.current?.click()}>
                  Upload a file
                </MenuItem>
                <MenuItem onSelect={() => setImporting(true)}>
                  Import from a GitHub link
                </MenuItem>
                {session?.githubEnabled &&
                  session.workspace?.role === "admin" && (
                    <>
                      <MenuSeparator />
                      <MenuItem asChild>
                        <Link to="/integrations">Connect a GitHub repo</Link>
                      </MenuItem>
                    </>
                  )}
              </MenuContent>
            </Menu>
          )
        }
      >
        {shared ? "Shared with me" : mine ? "Created by me" : "All skills"}
      </PageHeader>
      <div className="p-6">
        {error ||
          (data && (
            <Card className="overflow-x-auto">
              {data.length ? (
                <Table className="min-w-250 table-fixed">
                  <colgroup>
                    <col className="w-56 max-lg:w-44" />
                    <col />
                    <col className="w-40 max-lg:w-32" />
                    <col className="w-20" />
                    <col className="w-24" />
                    <col className="w-24" />
                    <col className="w-56 max-lg:w-48" />
                  </colgroup>
                  <thead>
                    <TableHeaderRow>
                      {["Name", "Description", "Shared with", "Version"].map(
                        (label) => (
                          <TableHead key={label}>{label}</TableHead>
                        ),
                      )}
                      <UsesHeader direction={direction} change={sort} />
                      <TableHead>Last used</TableHead>
                      <TableHead>Last change</TableHead>
                    </TableHeaderRow>
                  </thead>
                  <tbody>
                    {sortedUses(data, direction).map((row) => (
                      <TableRow
                        key={row.name}
                        className={
                          row.reachesAgents === false
                            ? "hover:bg-sub relative opacity-60"
                            : "hover:bg-sub relative"
                        }
                      >
                        <TableCell className="truncate font-mono">
                          <Link
                            className="after:absolute after:inset-0"
                            to={"/skills/" + row.name}
                          >
                            {row.name}
                            {row.source && (
                              <GitHubMark
                                className="text-ink-faint ml-2"
                                label="Lives in GitHub"
                              />
                            )}
                          </Link>
                        </TableCell>
                        <TableCell className="truncate">
                          {row.description}
                        </TableCell>
                        <TableCell className="truncate">
                          {audience(row)}
                        </TableCell>
                        <TableCell className="font-mono">
                          v{row.version}
                        </TableCell>
                        <UsageCells row={row} />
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
                <p className="p-3">
                  {shared
                    ? "Nothing has been shared with you yet."
                    : "No skills yet."}
                </p>
              )}
            </Card>
          ))}
      </div>
      <Input
        hidden
        ref={picker}
        type="file"
        aria-label="Upload a file"
        accept=".zip,.skill"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            try {
              saved(await uploadSkill(file));
            } catch (error) {
              setMessage((error as Error).message);
            }
        }}
      />
      {importing && (
        <ImportSkill close={() => setImporting(false)} saved={saved} />
      )}{" "}
      {message && <p role="status">{message}</p>}
      {editing && (
        <SkillEditor
          close={() => setEditing(false)}
          saved={(s) => navigate("/skills/" + s.name)}
        />
      )}
    </>
  );
}
