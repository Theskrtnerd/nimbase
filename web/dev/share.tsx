import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Link } from "lucide-react";
import Skill from "./skill";
import { Dialog, DialogContent, DialogFooter } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import {
  Menu,
  MenuTrigger,
  MenuContent,
  MenuCheckboxItem,
  MenuSeparator,
  MenuItem,
} from "../components/ui/menu";
import { Button } from "../components/ui/button";
import { ListRow } from "../components/ui/list-row";
function Permission({
  initial,
  defaultOpen,
}: {
  initial: string;
  defaultOpen?: boolean;
}) {
  const [level, setLevel] = useState(initial);
  return (
    <Menu defaultOpen={defaultOpen}>
      <MenuTrigger>{level}</MenuTrigger>
      <MenuContent>
        {["Can use", "Can edit"].map((v) => (
          <MenuCheckboxItem
            key={v}
            checked={v === level}
            onCheckedChange={() => setLevel(v)}
          >
            {v}
          </MenuCheckboxItem>
        ))}
        <MenuSeparator />
        <MenuItem danger>Remove access</MenuItem>
      </MenuContent>
    </Menu>
  );
}
export default function Share() {
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const close = () => navigate("/preview/skill");
  return (
    <>
      <Skill />
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          title="Share code-review"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            input.current?.focus();
          }}
          className="top-30 translate-y-0"
        >
          <div className="flex gap-2">
            <Input
              ref={input}
              className="min-w-0 flex-1"
              aria-label="Add a person, team or email"
              placeholder="Add a person, team or email"
            />
            <Button>Add</Button>
          </div>
          <div className="-mx-2">
            {[
              ["Hannah Lindqvist", "hannah@brackenmoor.example", "Can edit"],
              ["Platform team", "Team · 6 people", "Can edit"],
              ["Everyone at Brackenmoor", "Workspace · 24 people", "Can use"],
              ["marta.reyes@partner.example", "Outside Brackenmoor", "Can use"],
            ].map(([title, meta, level]) => (
              <ListRow
                key={title}
                title={title}
                meta={meta}
                trailing={
                  <Permission
                    initial={level}
                    defaultOpen={title === "Hannah Lindqvist"}
                  />
                }
              />
            ))}
          </div>
          <div className="border-line-soft flex items-center border-t pt-2">
            <Link className="size-4" />
            <ListRow
              className="flex-1"
              title="Anyone with the link"
              trailing={<Permission initial="Can use" />}
            />
          </div>
          <DialogFooter>
            <Button
              icon={<Link />}
              onClick={() =>
                navigator.clipboard.writeText(
                  new URL("/preview/skill", location.href).href,
                )
              }
            >
              Copy link
            </Button>
            <Button onClick={close}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
