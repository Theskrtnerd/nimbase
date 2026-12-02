import { useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
} from "react-router";
import { Ellipsis } from "lucide-react";
import { z } from "zod";
import {
  description,
  level,
  skillAccess,
  skillList,
  skillName,
} from "../../shared/skills";
import { request, useResource } from "../lib/api";
import { useAction } from "../lib/action";
import { Share } from "../components/share";
import { PageHeader } from "../components/page-header";
import { Breadcrumb } from "../components/ui/breadcrumb";
import { Button } from "../components/ui/button";
import { IconButton } from "../components/ui/icon-button";
import { Dialog, DialogContent, DialogFooter } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Segmented } from "../components/ui/segmented";
import {
  GitHubPicker,
  useGitHubPicker,
  type Preview,
} from "../components/import-skill";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "../components/ui/menu";
import { Card } from "../components/ui/card";
import {
  Table,
  TableHeaderRow,
  TableHead,
  TableRow,
  TableCell,
} from "../components/ui/table";
export const stackList = z.array(z.object({ name: skillName }));
const stack = z.object({
  name: skillName,
  description,
  level,
  canDelete: z.boolean(),
  skills: skillList,
});
function defaultName({ repo, folder }: Preview) {
  return (
    (folder.split("/").at(-1) || repo.split("/").at(-1) || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64)
      .replace(/-+$/, "") || "stack"
  );
}
export function NewStack({
  close,
  refresh,
}: {
  close: () => void;
  refresh: () => void;
}) {
  const [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [mode, setMode] = useState("Empty");
  const action = useAction(),
    navigate = useNavigate(),
    picker = useGitHubPicker();
  const github = mode === "From GitHub";
  const error = action.error && (
    <p className="text-danger" role="alert">
      {action.error}
    </p>
  );
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent title="New stack" className="max-h-dvh overflow-y-auto">
        <Segmented
          aria-label="Start"
          className="self-start"
          options={["Empty", "From GitHub"]}
          value={mode}
          disabled={action.busy}
          onValueChange={setMode}
        />
        {github && (
          <GitHubPicker
            picker={picker}
            action={action}
            found={(data) => {
              setName(defaultName(data));
              setDescription("Skills from " + data.repo);
            }}
          />
        )}
        {github && !picker.result ? (
          error
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(async () => {
                let skipped: string[] = [];
                let created: string;
                if (github) {
                  const result = await request(
                    "imports/github",
                    z.object({
                      stack: skillName,
                      skipped: z.array(z.string()),
                    }),
                    "POST",
                    {
                      url: picker.url,
                      names: picker.names,
                      stack: { name, description },
                    },
                  );
                  created = result.stack;
                  skipped = result.skipped;
                } else {
                  created = (
                    await request("stacks", stack, "POST", {
                      name,
                      description,
                    })
                  ).name;
                }
                refresh();
                close();
                navigate("/stacks/" + created, { state: { skipped } });
              });
            }}
          >
            <label className="grid gap-1.5">
              <span className="text-label font-medium">Name</span>
              <Input
                mono
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-label font-medium">Description</span>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            {error}
            <DialogFooter className="justify-end gap-2">
              <Button disabled={action.busy} variant="bare" onClick={close}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={
                  action.busy ||
                  !name ||
                  !description ||
                  (github && !picker.names.length)
                }
              >
                {action.busy ? "Creating…" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
function AddSkills({
  current,
  save,
  close,
}: {
  current: string[];
  save: (names: string[]) => Promise<void>;
  close: () => void;
}) {
  const list = useResource("skills", skillList);
  const [selected, select] = useState(current);
  const action = useAction();
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent title="Add skills">
        <div className="grid max-h-64 gap-1 overflow-auto">
          {list.data
            ?.filter((s) => s.access === "edit")
            .map((s) => (
              <label className="flex items-center gap-2" key={s.name}>
                <Input
                  type="checkbox"
                  checked={selected.includes(s.name)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...selected, s.name]
                        : selected.filter((n) => n !== s.name),
                    )
                  }
                />
                {s.name}
              </label>
            ))}
        </div>
        {(action.error || list.error) && (
          <p className="text-danger">{action.error || list.error}</p>
        )}
        <DialogFooter>
          <Button
            variant="primary"
            disabled={!list.data || action.busy}
            onClick={() =>
              action.run(() =>
                save([
                  ...current.filter((n) => selected.includes(n)),
                  ...selected.filter((n) => !current.includes(n)),
                ]),
              )
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
const stacksIndex = z.array(
  z.object({ name: skillName, description, skillCount: z.number() }),
);
export function Stacks() {
  const { data, error } = useResource("stacks", stacksIndex);
  const refresh = useOutletContext<() => void>();
  const [creating, create] = useState(false);
  return (
    <>
      <PageHeader
        actions={
          <Button variant="primary" onClick={() => create(true)}>
            New stack
          </Button>
        }
      >
        Stacks
      </PageHeader>
      <div className="p-6">
        {error ||
          (data && (
            <Card>
              {data.length ? (
                <Table>
                  <thead>
                    <TableHeaderRow>
                      {["Name", "Description", "Skills"].map((label) => (
                        <TableHead key={label}>{label}</TableHead>
                      ))}
                    </TableHeaderRow>
                  </thead>
                  <tbody>
                    {data.map((row) => (
                      <TableRow
                        key={row.name}
                        className="hover:bg-sub relative"
                      >
                        <TableCell className="font-mono">
                          <Link
                            className="after:absolute after:inset-0"
                            to={"/stacks/" + row.name}
                          >
                            {row.name}
                          </Link>
                        </TableCell>
                        <TableCell>{row.description}</TableCell>
                        <TableCell>{row.skillCount}</TableCell>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <p className="p-4">No stacks yet.</p>
              )}
            </Card>
          ))}
      </div>
      {creating && <NewStack close={() => create(false)} refresh={refresh} />}
    </>
  );
}
export function StackPage() {
  const { name } = useParams();
  return <Detail key={name} name={name!} />;
}
function Detail({ name }: { name: string }) {
  const path = "stacks/" + encodeURIComponent(name),
    detail = useResource(path, stack),
    access = useResource(path + "/access", skillAccess);
  const refresh = useOutletContext<() => void>();
  const [dialog, setDialog] = useState("");
  const close = () => setDialog("");
  const navigate = useNavigate(),
    action = useAction();
  const skipped = useLocation().state?.skipped as string[] | undefined;
  const data = detail.data;
  return (
    <>
      <PageHeader>
        <Breadcrumb
          parents={[{ label: "Stacks", href: "/stacks" }]}
          current={{ label: name, mono: true }}
        />
      </PageHeader>
      {detail.error && <p className="text-danger">{detail.error}</p>}
      {data && (
        <section className="px-6 py-5">
          {!!skipped?.length && (
            <p role="status" className="mb-4">
              Skipped: {skipped.join(" ")}
            </p>
          )}
          <header className="mb-5 flex items-center gap-2">
            <div className="flex-1">
              <h1 className="text-title font-mono font-semibold">{name}</h1>
              <p>{data.description}</p>
              <p className="text-label text-ink-faint">
                {data.skills.length}{" "}
                {data.skills.length === 1 ? "skill" : "skills"}
              </p>
            </div>
            {(access.data?.level ?? data.level) === "edit" && (
              <>
                <Button onClick={() => setDialog("add")}>Add skills</Button>
                <Button
                  variant="primary"
                  disabled={!access.data}
                  onClick={() => setDialog("share")}
                >
                  Share
                </Button>
              </>
            )}
            {(access.data?.canDelete ?? data.canDelete) && (
              <Menu>
                <MenuTrigger asChild>
                  <IconButton aria-label="More">
                    <Ellipsis />
                  </IconButton>
                </MenuTrigger>
                <MenuContent>
                  <MenuItem danger onSelect={() => setDialog("delete")}>
                    Delete stack
                  </MenuItem>
                </MenuContent>
              </Menu>
            )}
          </header>
          {access.error && <p className="text-danger">{access.error}</p>}
          <Card>
            {data.skills.length ? (
              <Table className="table-fixed">
                <colgroup>
                  <col className="w-56 max-lg:w-44" />
                  <col />
                  <col className="w-20" />
                </colgroup>
                <thead>
                  <TableHeaderRow>
                    {["Name", "Description", "Version"].map((label) => (
                      <TableHead key={label}>{label}</TableHead>
                    ))}
                  </TableHeaderRow>
                </thead>
                <tbody>
                  {data.skills.map((s) => (
                    <TableRow
                      className="hover:bg-sub cursor-pointer"
                      key={s.name}
                      onClick={() => navigate("/skills/" + s.name)}
                    >
                      <TableCell className="truncate">
                        <Link className="font-mono" to={"/skills/" + s.name}>
                          {s.name}
                        </Link>
                      </TableCell>
                      <TableCell className="truncate">
                        {s.description}
                      </TableCell>
                      <TableCell>v{s.version}</TableCell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="p-4">No skills in this stack yet.</p>
            )}
          </Card>
          {dialog === "add" && (
            <AddSkills
              current={data.skills.map((s) => s.name)}
              close={close}
              save={async (skills) => {
                detail.setData(await request(path, stack, "PUT", { skills }));
                close();
              }}
            />
          )}
          {dialog === "share" && access.data && (
            <Share
              resource="stacks"
              onAccessLost={refresh}
              name={name}
              access={access.data}
              update={(a) => {
                access.setData(a);
                refresh();
              }}
              close={close}
            />
          )}
          {dialog === "delete" && (
            <Dialog open onOpenChange={close}>
              <DialogContent title={"Delete " + name + "?"}>
                <p>This removes the stack. Its skills stay.</p>
                {action.error && <p className="text-danger">{action.error}</p>}
                <DialogFooter>
                  <Button variant="bare" onClick={close}>
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    disabled={action.busy}
                    onClick={() =>
                      action.run(async () => {
                        await request(path, z.unknown(), "DELETE");
                        refresh();
                        navigate("/");
                      })
                    }
                  >
                    Delete
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </section>
      )}
    </>
  );
}
