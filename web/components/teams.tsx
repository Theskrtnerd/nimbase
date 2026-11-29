import { Card } from "./ui/card";
import {
  Table,
  TableHeaderRow,
  TableHead,
  TableRow,
  TableCell,
} from "./ui/table";
import { useState } from "react";
import { z } from "zod";
import { teams, people } from "../../shared/skills";
import { useResource, request } from "../lib/api";
import { useAction } from "../lib/action";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogFooter } from "./ui/dialog";
type Team = z.infer<typeof teams>[number];
type People = z.infer<typeof people>;
export function Teams({
  members,
  admin,
  refresh,
}: {
  members: People;
  admin: boolean;
  refresh: () => void;
}) {
  const [revision, reload] = useState(0);
  const { data, error } = useResource("teams", teams, revision);
  const [selected, select] = useState<Team | null | undefined>();
  return (
    <>
      {admin && (
        <Button className="mb-4" onClick={() => select(null)}>
          New team
        </Button>
      )}
      {error && <p className="text-danger">{error}</p>}
      {data?.length === 0 && <p>No teams yet.</p>}
      {Boolean(data?.length) && (
        <Card>
          <Table>
            <thead>
              <TableHeaderRow>
                <TableHead>Name</TableHead>
                <TableHead>Members</TableHead>
              </TableHeaderRow>
            </thead>
            <tbody>
              {data?.map((t) => (
                <TableRow
                  key={t.id}
                  onClick={admin ? () => select(t) : undefined}
                  className={admin ? "hover:bg-sub cursor-pointer" : undefined}
                >
                  <TableCell>
                    {admin ? (
                      <Button variant="bare" onClick={() => select(t)}>
                        {t.name}
                      </Button>
                    ) : (
                      t.name
                    )}
                  </TableCell>
                  <TableCell>
                    {t.members.map((m) => m.name).join(", ")}
                  </TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {selected !== undefined && (
        <TeamEditor
          team={selected}
          members={members}
          close={() => select(undefined)}
          refresh={() => {
            reload((v) => v + 1);
            refresh();
          }}
        />
      )}
    </>
  );
}
function TeamEditor({
  team,
  members,
  close,
  refresh,
}: {
  team: Team | null;
  members: People;
  close: () => void;
  refresh: () => void;
}) {
  const [id, setId] = useState(team?.id);
  const [name, setName] = useState(team?.name ?? "");
  const [ids, setIds] = useState(team?.members.map((m) => m.id) ?? []);
  const action = useAction();
  const [deleting, confirm] = useState(false);
  function save() {
    return action.run(async () => {
      let target = id;
      if (!target) {
        target = (await request("teams", teams.element, "POST", { name })).id;
        setId(target);
        refresh();
      }
      if (id || ids.length)
        await request("teams/" + target, z.unknown(), "PATCH", {
          name,
          memberIds: ids,
        });
      refresh();
      close();
    });
  }
  if (deleting)
    return (
      <Dialog open onOpenChange={() => confirm(false)}>
        <DialogContent title={"Delete " + (team?.name ?? name) + "?"}>
          <p>This removes the team and what was shared with it.</p>
          {action.error && (
            <p role="alert" className="text-danger">
              {action.error}
            </p>
          )}
          <DialogFooter>
            <Button variant="bare" onClick={() => confirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await request("teams/" + id, z.unknown(), "DELETE");
                  refresh();
                  close();
                })
              }
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  return (
    <Dialog
      open
      onOpenChange={() => {
        if (!action.busy) close();
      }}
    >
      <DialogContent title={id ? "Edit team" : "New team"}>
        <label className="grid gap-1">
          Name
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="grid max-h-64 gap-1 overflow-auto">
          {members.map(
            (m) =>
              m.id && (
                <label className="flex items-center gap-2" key={m.id}>
                  <Input
                    type="checkbox"
                    checked={ids.includes(m.id)}
                    onChange={(e) =>
                      setIds(
                        e.target.checked
                          ? [...ids, m.id!]
                          : ids.filter((i) => i !== m.id),
                      )
                    }
                  />
                  {m.name}
                </label>
              ),
          )}
        </div>
        {action.error && (
          <p role="alert" className="text-danger">
            {action.error}
          </p>
        )}
        <DialogFooter>
          {id && (
            <Button
              disabled={action.busy}
              variant="danger"
              onClick={() => confirm(true)}
            >
              Delete team
            </Button>
          )}
          <Button
            className="ml-auto"
            disabled={!name.trim() || action.busy}
            variant="primary"
            onClick={save}
          >
            {id ? "Save" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
