import { PageHeader } from "../components/page-header";
import { useContext, useState } from "react";
import { Account } from "../session";
import { workspace } from "../../shared/skills";
import { request } from "../lib/api";
import { Input } from "../components/ui/input";
import { Button } from "../components/ui/button";
export function Settings() {
  const account = useContext(Account)!;
  const ws = account.session.workspace!;
  const [name, setName] = useState(ws.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeader>Settings</PageHeader>
      <form
        className="grid max-w-md justify-items-start gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (ws.role !== "admin") return;
          setBusy(true);
          try {
            const saved = await request("workspace", workspace, "PATCH", {
              name,
            });
            account.setWorkspace(saved);
            setName(saved.name);
            setError("");
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="grid w-full gap-2">
          Workspace name
          <Input
            maxLength={60}
            value={name}
            readOnly={ws.role !== "admin"}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {ws.role === "admin" && (
          <Button type="submit" disabled={busy}>
            Save
          </Button>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </>
  );
}
