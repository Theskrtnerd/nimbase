import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { X } from "lucide-react";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { Button } from "../components/ui/button";
import { IconButton } from "../components/ui/icon-button";
import { Dialog, DialogContent, DialogFooter } from "../components/ui/dialog";
import Skills from "./skills";

const instructions = `# Meeting notes

1. Read the whole transcript before writing.
2. List each decision on its own line.
3. List next steps with an owner and a date.
4. Quote the customer when a decision depends on them.
5. Keep it to one page.`;

export default function NewSkill() {
  const navigate = useNavigate();
  const close = () => navigate("/preview/skills");
  const editor = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState(["template.md"]);
  return (
    <>
      <Skills />
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          title="New skill"
          className="top-24 translate-y-0"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            editor.current?.focus();
          }}
        >
          <label className="grid gap-1.5">
            <span className="text-label font-medium">Name</span>
            <Input mono defaultValue="meeting-notes" />
          </label>
          <label className="grid gap-1.5">
            <span className="text-label font-medium">Description</span>
            <Input defaultValue="Turn a call transcript into decisions and next steps." />
          </label>
          <label className="grid gap-1.5">
            <span className="text-label font-medium">Instructions</span>
            <Textarea
              mono
              rows={8}
              ref={editor}
              className="text-label resize-none"
              defaultValue={instructions}
            />
          </label>
          <fieldset>
            <legend className="text-label mb-2 font-medium">Files</legend>
            <div className="flex flex-wrap items-center gap-3">
              <Input
                hidden
                type="file"
                multiple
                ref={picker}
                onChange={(event) => {
                  const names = Array.from(
                    event.target.files ?? [],
                    (file) => file.name,
                  );
                  setFiles((current) => [...new Set([...current, ...names])]);
                  event.target.value = "";
                }}
              />
              <Button onClick={() => picker.current?.click()}>Add files</Button>
              {files.map((file) => (
                <span
                  key={file}
                  className="bg-sub rounded-row text-label flex items-center gap-2 px-2 font-mono"
                >
                  {file}
                  <IconButton
                    aria-label={`Remove ${file}`}
                    className="size-5"
                    onClick={() =>
                      setFiles((current) =>
                        current.filter((name) => name !== file),
                      )
                    }
                  >
                    <X />
                  </IconButton>
                </span>
              ))}
            </div>
          </fieldset>
          <DialogFooter className="justify-end gap-2">
            <Button variant="bare" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" onClick={close}>
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
