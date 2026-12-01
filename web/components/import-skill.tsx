import { useState } from "react";
import { z } from "zod";

import { skillName, summary } from "../../shared/skills";
import { request } from "../lib/api";
import { useAction } from "../lib/action";
import { Dialog, DialogContent, DialogFooter } from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export async function uploadSkill(file: File) {
  const [{ unzipSync }, { parse }] = await Promise.all([
    import("fflate"),
    import("yaml"),
  ]);
  let unpacked = 0;
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      unpacked += entry.originalSize;
      if (unpacked > 16 * 1048576)
        throw new Error("Keep the unpacked archive within 16 MB.");
      return true;
    },
  });
  const docs = Object.keys(archive).filter(
    (p) => p.split("/").at(-1) === "SKILL.md",
  );
  if (!docs.length) throw new Error("No SKILL.md found in this archive.");
  if (docs.length > 1)
    throw new Error("Choose an archive with only one skill folder.");
  if (docs[0].split("/").length > 2)
    throw new Error("Put SKILL.md at the top level or inside one folder.");
  const prefix = docs[0].slice(0, -8),
    files = [],
    skipped = [];
  let document = "";
  for (const [path, data] of Object.entries(archive)) {
    if (!path.startsWith(prefix) || path.endsWith("/")) continue;
    let content;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(data);
      if (content.includes("\0")) throw new Error();
    } catch {
      skipped.push(path);
      continue;
    }
    if (data.length > 1048576) throw new Error("Keep each file within 1 MB.");
    if (path === docs[0]) document = content;
    files.push({ path: path.slice(prefix.length), content });
  }
  const header = /^---\r?\n([\s\S]*?)^---\r?$(?:\n|$)/m.exec(document);
  if (!header || header.index)
    throw new Error("Start SKILL.md with YAML front matter.");
  const name = skillName.parse(parse(header[1])?.name);
  await request("skills/" + name + "/files", summary, "PUT", {
    files,
    message: "Upload skill folder",
    createOnly: true,
  });
  return (
    "Imported " +
    name +
    "." +
    (skipped.length ? " Skipped (not text): " + skipped.join(", ") : "")
  );
}
const preview = z.object({
  skills: z.array(
    z.object({
      folder: z.string(),
      name: z.string(),
      description: z.string(),
      reason: z.string().optional(),
    }),
  ),
});
export function ImportSkill({
  close,
  saved,
}: {
  close: () => void;
  saved: (message: string) => void;
}) {
  const [url, setUrl] = useState(""),
    [result, setResult] = useState<z.infer<typeof preview>>(),
    [names, select] = useState<string[]>([]);
  const action = useAction();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent title="Import from GitHub">
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              const data = await request(
                "imports/github/preview",
                preview,
                "POST",
                { url },
              );
              const ready = data.skills.filter((s) => !s.reason);
              setResult(data);
              select(ready.length === 1 ? [ready[0].name] : []);
            });
          }}
        >
          <label htmlFor="github-link">GitHub link</label>
          <div className="flex gap-2">
            <Input
              id="github-link"
              className="min-w-0 flex-1"
              placeholder="owner/repo"
              value={url}
              disabled={action.busy}
              onChange={(e) => {
                setUrl(e.target.value);
                setResult(undefined);
              }}
            />
            <Button type="submit" disabled={!url || action.busy}>
              Find skills
            </Button>
          </div>
        </form>
        {result && (
          <div className="grid max-h-72 gap-3 overflow-auto">
            {!result.skills.length && <p>No skills found.</p>}
            {result.skills.map((s) => (
              <label className="flex items-start gap-2" key={s.folder}>
                <Input
                  className="mt-0.5 size-4 shrink-0"
                  type="checkbox"
                  checked={!s.reason && names.includes(s.name)}
                  disabled={!!s.reason || action.busy}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...names, s.name]
                        : names.filter((n) => n !== s.name),
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="font-mono">{s.name}</span>
                  <span className="text-caption text-ink-faint line-clamp-2">
                    {s.reason || s.description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {action.error && (
          <p role="alert" className="text-danger">
            {action.error}
          </p>
        )}
        {result && (
          <DialogFooter>
            <Button
              variant="primary"
              disabled={!names.length || action.busy}
              onClick={() =>
                action.run(async () => {
                  const data = await request(
                    "imports/github",
                    z.object({
                      imported: z.array(z.string()),
                      skipped: z.array(z.string()),
                    }),
                    "POST",
                    { url, names },
                  );
                  saved(
                    [
                      "Imported " +
                        data.imported.length +
                        (data.imported.length === 1 ? " skill." : " skills."),
                      ...data.skipped,
                    ].join(" "),
                  );
                  close();
                })
              }
            >
              Import
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
