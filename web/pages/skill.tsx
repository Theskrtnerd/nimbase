import { PageHeader } from "../components/page-header";
import { useState } from "react";
import { useParams } from "react-router";
import Markdown from "react-markdown";
import { skillDetail } from "../../shared/skills";
import { ago, useResource } from "../lib/api";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Breadcrumb } from "../components/ui/breadcrumb";
import { SkillEditor } from "../components/skill-editor";
export default function Skill() {
  const { name } = useParams();
  return <Detail key={name} name={name!} />;
}
function Detail({ name }: { name: string }) {
  const { data, setData, error } = useResource(
    "skills/" + encodeURIComponent(name),
    skillDetail,
  );
  const [path, setPath] = useState("SKILL.md");
  const [editing, setEditing] = useState(false);
  const shown = data?.files.find((f) => f.path === path)?.content ?? "";
  return (
    <>
      <PageHeader>
        <Breadcrumb
          parents={[{ href: "/", label: "All skills" }]}
          current={{ label: name, mono: true }}
        />
      </PageHeader>
      {!data ? (
        <p className="p-6">{error}</p>
      ) : (
        <>
          <div className="px-6 pt-5">
            <header className="mb-5 flex items-center gap-3">
              <div className="flex-1">
                <h1 className="text-title font-mono font-semibold">{name}</h1>
                <p>{data.description}</p>
                <p className="text-label text-ink-faint">
                  v{data.version} ·{" "}
                  {data.authorAgent
                    ? `${data.authorName.trim().split(/\s+/)[0]}'s agent`
                    : data.authorName}{" "}
                  · {ago(data.createdAt)}
                </p>
              </div>
              <Button onClick={() => setEditing(true)}>Edit</Button>
            </header>
            <div className="flex items-start gap-6">
              <nav aria-label="Files" className="grid w-46 gap-1">
                {data.files.map((f) => (
                  <Button
                    key={f.path}
                    variant="bare"
                    className={
                      "justify-start font-mono " +
                      (path === f.path ? "bg-accent-tint" : "")
                    }
                    aria-pressed={path === f.path}
                    onClick={() => setPath(f.path)}
                  >
                    {f.path}
                  </Button>
                ))}
              </nav>
              <Card className="min-w-0 flex-1 p-6">
                {path.endsWith(".md") ? (
                  <article className="[&_h1]:text-title [&_code]:bg-sub [&_code]:rounded-tag [&_pre]:bg-sub [&_pre]:rounded-control space-y-1.5 leading-relaxed [&_code]:px-1 [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-auto [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-5">
                    <Markdown skipHtml>
                      {path === "SKILL.md" ? data.instructions : shown}
                    </Markdown>
                  </article>
                ) : (
                  <pre className="overflow-auto font-mono">{shown}</pre>
                )}
              </Card>
            </div>
          </div>
          {editing && (
            <SkillEditor
              skill={data}
              close={() => setEditing(false)}
              saved={(s) => {
                setData(s);
                setEditing(false);
              }}
            />
          )}
        </>
      )}
    </>
  );
}
