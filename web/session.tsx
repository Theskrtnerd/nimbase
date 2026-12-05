import googleLogo from "./components/google.svg";
import { GitHubMark } from "./components/ui/github-mark";
import { createContext, useEffect, useRef, useState } from "react";
import { useParams, useLocation, useNavigate, Outlet } from "react-router";
import { z } from "zod";
import * as api from "../shared/skills";
import { useAction } from "./lib/action";
import { useResource, request } from "./lib/api";
import { AccessFrame, LegalLink, setupSteps } from "./components/access-frame";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
type Session = z.infer<typeof api.session>;
export const Account = createContext<{
  session: Session;
  setWorkspace: (workspace: NonNullable<Session["workspace"]>) => void;
  refresh: () => Promise<void>;
  setName: (name: string) => void;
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
      <AccessFrame>
        <p role="alert">
          {error === "Invite not found."
            ? "This invite link is no longer valid."
            : error}
        </p>
        <Button asChild>
          <a href="/">Go to Nimbase</a>
        </Button>
      </AccessFrame>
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
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const link = useAction();
  const location = useLocation();
  const shared = /^\/k\/[A-Za-z0-9_-]+\/action\/signin$/.test(
    location.pathname,
  );
  const callbackURL =
    join?.callback ??
    (shared ? location.pathname : undefined) ??
    (location.pathname === "/login" ? "/login" + location.search : "/");
  const navigate = useNavigate();
  const resuming = ["/login", "/consent"].includes(location.pathname);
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
  if (!join && session?.user && (session.workspace || resuming))
    return (
      <Account.Provider
        value={{
          session,
          signOut,
          refresh: async () =>
            setSession(await request("session", api.session)),
          setName: (name) =>
            setSession((s) =>
              s?.user ? { ...s, user: { ...s.user, name } } : s,
            ),
          setWorkspace: (workspace) =>
            setSession((s) => (s ? { ...s, workspace } : s)),
        }}
      >
        {(error || actionError) && <p role="alert">{error || actionError}</p>}
        <Outlet />
      </Account.Provider>
    );
  if (!session) return <p role="status">{error}</p>;
  return (
    <AccessFrame
      legal={session.legal}
      steps={session.user && !join && !resuming ? setupSteps : undefined}
      current="Workspace"
    >
      <h1 className="text-title font-semibold">
        {sent && !session.user
          ? session.emailLink === "log"
            ? "Check the server log"
            : "Check your inbox"
          : join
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
              navigate("/welcome", { replace: true });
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
              if (!resuming && !shared) navigate("/welcome", { replace: true });
            });
          }}
        >
          {session.offer && (
            <Button
              variant="primary"
              type="button"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const workspace = await request(
                    "workspaces/join",
                    api.workspace,
                    "POST",
                    { id: session.offer!.id },
                  );
                  setSession({ ...session, workspace });
                  if (!resuming && !shared)
                    navigate("/welcome", { replace: true });
                })
              }
            >
              Join {session.offer.name}
            </Button>
          )}
          <div className="grid gap-2">
            <label htmlFor="workspace-name">Workspace name</label>
            <Input
              id="workspace-name"
              maxLength={60}
              required
              name="name"
              defaultValue="Personal Org"
              placeholder="Personal Org"
            />
          </div>
          <Button disabled={busy} variant="primary" type="submit">
            Create
          </Button>
        </form>
      ) : sent ? (
        <>
          <p role="status" className="break-words">
            {session.emailLink === "log"
              ? "Email is not set up on this server. The sign-in link is in the server log."
              : `We sent a sign-in link to ${email}. It expires in 10 minutes.`}
          </p>
          <Button
            variant="bare"
            className="justify-self-start"
            onClick={() => setSent(false)}
          >
            Use another email
          </Button>
        </>
      ) : (
        <>
          {[...session.providers]
            .sort((a, b) => Number(b === "google") - Number(a === "google"))
            .map((provider) => (
              <Button
                key={provider}
                className="relative"
                icon={
                  provider === "github" ? (
                    <GitHubMark className="absolute left-3" />
                  ) : (
                    <img
                      alt=""
                      className="absolute left-3 size-4"
                      src={googleLogo}
                    />
                  )
                }
                disabled={busy || link.busy}
                onClick={() =>
                  act(async () => {
                    const { url } = await request(
                      "auth/sign-in/social",
                      z.object({ url: z.url() }),
                      "POST",
                      {
                        provider,
                        callbackURL,
                      },
                    );
                    window.location.assign(url);
                  })
                }
              >
                Continue with {provider === "github" ? "GitHub" : "Google"}
              </Button>
            ))}
          {session.providers.length > 0 && (
            <div className="text-caption text-ink-faint flex items-center gap-3">
              <span className="bg-line h-px flex-1" />
              or
              <span className="bg-line h-px flex-1" />
            </div>
          )}
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void link.run(async () => {
                try {
                  await request(
                    "auth/sign-in/magic-link",
                    z.object({ status: z.literal(true) }),
                    "POST",
                    { email: email.trim(), callbackURL, errorCallbackURL: "/" },
                  );
                } catch {
                  throw new Error("Could not send a sign-in link. Try again.");
                }
                setSent(true);
              });
            }}
          >
            <label htmlFor="email">Email</label>
            <Input
              id="email"
              required
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              disabled={link.busy || busy}
              onChange={(e) => setEmail(e.target.value)}
            />
            {(link.error ||
              new URLSearchParams(location.search).has("error")) && (
              <p role="alert" className="text-danger">
                {link.error ||
                  "That sign-in link is no longer valid. Request a new one."}
              </p>
            )}
            <Button
              variant="primary"
              type="submit"
              disabled={busy || link.busy}
            >
              {link.busy ? "Sending link…" : "Continue with email"}
            </Button>
          </form>
          {session.legal && (
            <p className="text-caption text-ink-faint">
              By continuing you agree to the{" "}
              <LegalLink href={session.legal.terms}>Terms</LegalLink> and{" "}
              <LegalLink href={session.legal.privacy}>Privacy Policy</LegalLink>
              .
            </p>
          )}
        </>
      )}
      {session.user && (
        <div className="flex items-center justify-between gap-2">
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
        </div>
      )}
      {!session.user && session.devSignIn && (
        <Button
          variant="bare"
          disabled={busy || link.busy}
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
    </AccessFrame>
  );
}
