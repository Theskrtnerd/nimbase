import { createContext, useEffect, useRef, useState } from "react";
import { useParams, useNavigate, Outlet } from "react-router";
import { z } from "zod";
import * as api from "../shared/skills";
import { useAction } from "./lib/action";
import { useResource, request } from "./lib/api";
import { Card } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
type Session = z.infer<typeof api.session>;
export const Account = createContext<{
  session: Session;
  setWorkspace: (workspace: NonNullable<Session["workspace"]>) => void;
  signOut: () => void;
} | null>(null);
export function JoinGate() {
  const { token } = useParams();
  return <Join key={token} token={token!} />;
}
function Join({ token }: { token: string }) {
  const path = "invites/" + encodeURIComponent(token);
  const { data, error } = useResource(path, api.invitePreview);
  if (error)
    return (
      <main className="grid min-h-dvh place-items-center">
        <Card className="grid w-80 gap-4 p-6">
          <p role="alert">
            {error === "Invite not found."
              ? "This invite link is no longer valid."
              : error}
          </p>
          <Button asChild>
            <a href="/">Go to Nimbase</a>
          </Button>
        </Card>
      </main>
    );
  return data ? (
    <SessionGate
      join={{
        path,
        name: data.workspace,
        callback: "/join/" + encodeURIComponent(token),
      }}
    />
  ) : null;
}
export function SessionGate({
  join,
}: { join?: { path: string; name: string; callback: string } } = {}) {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");
  const { busy, error: actionError, run: act } = useAction();
  const initial = useRef<Promise<Session> | null>(null);
  useEffect(() => {
    let active = true;
    initial.current ??= request("session", api.session).then(async (s) => {
      if (!join && !s.user && s.devSignIn) {
        await request(
          "auth/dev/sign-in",
          z.object({ id: z.string(), email: z.email() }),
          "POST",
          {},
        );
        return request("session", api.session);
      }
      return s;
    });
    initial.current
      .then((s) => {
        if (active) setSession(s);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [join]);
  const signOut = () =>
    act(async () => {
      await request(
        "auth/sign-out",
        z.object({ success: z.boolean() }),
        "POST",
        {},
      );
      setSession(await request("session", api.session));
    });
  if (!join && session?.user && session.workspace)
    return (
      <Account.Provider
        value={{
          session,
          signOut,
          setWorkspace: (workspace) => setSession({ ...session, workspace }),
        }}
      >
        {(error || actionError) && <p role="alert">{error || actionError}</p>}
        <Outlet />
      </Account.Provider>
    );
  if (!session) return <p role="status">{error}</p>;
  return (
    <main className="grid min-h-dvh place-items-center">
      <Card className="grid w-80 gap-4 p-6">
        <img alt="Nimbase" src="/mark.svg" className="size-6" />
        <h1 className="text-title font-semibold">
          {join
            ? "Join " + join.name
            : session.user
              ? "Name your workspace"
              : "Sign in to Nimbase"}
        </h1>
        {join && session.user ? (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await request(join.path + "/accept", api.workspace, "POST");
                navigate("/", { replace: true });
              })
            }
          >
            Join
          </Button>
        ) : session.user ? (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const name = new FormData(e.currentTarget).get("name");
              void act(async () => {
                const workspace = await request(
                  "workspaces",
                  api.workspace,
                  "POST",
                  { name },
                );
                setSession({ ...session, workspace });
              });
            }}
          >
            <Input required name="name" aria-label="Workspace name" />
            <Button disabled={busy} variant="primary" type="submit">
              Create
            </Button>
            <p className="text-caption text-ink-faint">
              Signed in as {session.user.email}
            </p>
            <Button
              variant="bare"
              type="button"
              disabled={busy}
              onClick={signOut}
            >
              Sign out
            </Button>
          </form>
        ) : session.providers.length ? (
          session.providers.map((provider) => (
            <Button
              key={provider}
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const { url } = await request(
                    "auth/sign-in/social",
                    z.object({ url: z.url() }),
                    "POST",
                    {
                      provider,
                      callbackURL: join
                        ? join.callback
                        : location.pathname === "/login"
                          ? "/login" + location.search
                          : "/",
                    },
                  );
                  window.location.assign(url);
                })
              }
            >
              Continue with {provider === "github" ? "GitHub" : "Google"}
            </Button>
          ))
        ) : session.devSignIn ? null : (
          <p>No sign-in provider is set up.</p>
        )}
        {!session.user && session.devSignIn && (
          <Button
            disabled={busy}
            onClick={() =>
              act(async () => {
                await request(
                  "auth/dev/sign-in",
                  z.object({ id: z.string(), email: z.email() }),
                  "POST",
                  {},
                );
                setSession(await request("session", api.session));
              })
            }
          >
            Continue as sample user
          </Button>
        )}
        {(error || actionError) && (
          <p role="alert" className="text-danger">
            {actionError === "Invite not found." && join
              ? "This invite link is no longer valid."
              : actionError || error}
          </p>
        )}
      </Card>
    </main>
  );
}
