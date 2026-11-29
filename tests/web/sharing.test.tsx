import { afterEach, test, expect, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { App } from "../../web/app";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const person = {
  id: "a",
  name: "Fern Vale",
  email: "fern@vale.example",
  role: "admin",
  teams: ["Design"],
};
const colleague = {
  id: "b",
  name: "Ash Vale",
  email: "ash@vale.example",
  role: "member",
  teams: [],
};
const team = { id: "t", name: "Design", members: [person] };
const workspace = { id: "w", name: "Vale", role: "admin" };
const session = {
  user: person,
  workspace,
  providers: ["github"],
  devSignIn: false,
};
const detail = {
  name: "review",
  description: "Review changes",
  version: 1,
  authorName: "Fern Vale",
  authorAgent: null,
  createdAt: "2026-01-01T00:00:00Z",
  instructions: "Review",
  message: "Create",
  files: [],
};
const permission = {
  level: "edit",
  canDelete: true,
  canChangeAccess: true,
  grants: [],
};
function open(path: string, data: Record<string, unknown> = {}) {
  const routes: Record<string, unknown> = {
    session: session,
    people: [person, colleague],
    teams: [team],
    skills: [],
    "skills/review": detail,
    "skills/review/access": permission,
    "invites/token": { workspace: "Vale" },
    ...data,
  };
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    const key = url.slice(5);
    const value = routes[options.method + " " + key] ?? routes[key];
    if (value === undefined) throw Error("Unexpected request " + url);
    return value instanceof Response ? value.clone() : Response.json(value);
  });
  vi.stubGlobal("fetch", fetch);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return { user: userEvent.setup(), fetch, routes };
}
const button = (name: string) => screen.findByRole("button", { name });
test("admin changes a role and sees the last admin refusal", async () => {
  const { user, fetch, routes } = open("/people", {
    "PATCH people/b": {},
    "PATCH people/a": Response.json(
      { message: "Keep one admin." },
      { status: 409 },
    ),
  });
  const row = await screen.findByRole("row", { name: /Ash Vale/ });
  await user.click(within(row).getByRole("button"));
  routes.people = [person, { ...colleague, role: "admin" }];
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Admin" }),
  );
  expect(fetch).toHaveBeenCalledWith(
    "/api/people/b",
    expect.objectContaining({ method: "PATCH", body: '{"role":"admin"}' }),
  );
  await user.click(
    within(await screen.findByRole("row", { name: /Fern Vale/ })).getByRole(
      "button",
    ),
  );
  expect(screen.getByText("Leave workspace")).toBeTruthy();
  await user.click(screen.getByRole("menuitemcheckbox", { name: "Member" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Keep one admin.",
  );
});
test("members see plain roles and team membership", async () => {
  open("/people", {
    session: { ...session, workspace: { ...workspace, role: "member" } },
  });
  const row = await screen.findByRole("row", { name: /Fern Vale/ });
  expect(within(row).getByText("Design")).toBeTruthy();
  expect(within(row).getByText("Admin")).toBeTruthy();
  expect(within(row).queryByRole("button")).toBeNull();
  expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
});
test("creates, replaces and turns off the invite", async () => {
  const { user, routes } = open("/people", {
    invite: { token: null },
    "POST invite": { token: "one" },
    "DELETE invite": { token: null },
  });
  await user.click(await button("Invite"));
  await user.click(await button("Create invite link"));
  expect(await screen.findByText(location.origin + "/join/one")).toBeTruthy();
  routes["POST invite"] = { token: "two" };
  await user.click(await button("Replace link"));
  expect(await screen.findByText(location.origin + "/join/two")).toBeTruthy();
  await user.click(await button("Turn off link"));
  expect(await button("Create invite link")).toBeTruthy();
});
test("creates a team with members and edits its name and membership", async () => {
  const { user, fetch, routes } = open("/people", {
    teams: [],
    "POST teams": team,
    "PATCH teams/t": team,
  });
  await user.click(await screen.findByRole("tab", { name: "Teams" }));
  expect(await screen.findByText("No teams yet.")).toBeTruthy();
  await user.click(await button("New team"));
  await user.type(screen.getByLabelText("Name"), "Design");
  await user.click(screen.getByLabelText("Fern Vale"));
  routes.teams = [team];
  await user.click(await button("Create"));
  expect(fetch).toHaveBeenCalledWith(
    "/api/teams/t",
    expect.objectContaining({
      body: JSON.stringify({ name: "Design", memberIds: ["a"] }),
    }),
  );
  expect(screen.getByRole("columnheader", { name: "Members" })).toBeTruthy();
  await user.click(await button("Design"));
  await user.clear(screen.getByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "Studio");
  await user.click(screen.getByLabelText("Ash Vale"));
  await user.click(await button("Save"));
  expect(fetch).toHaveBeenCalledWith(
    "/api/teams/t",
    expect.objectContaining({
      body: JSON.stringify({ name: "Studio", memberIds: ["a", "b"] }),
    }),
  );
});
test("join offers configured sign-ins and preserves the return address", async () => {
  const { user, fetch } = open("/join/token", {
    session: { ...session, user: null, workspace: null, devSignIn: true },
    "POST auth/sign-in/social": Response.json(
      { message: "Unavailable" },
      { status: 503 },
    ),
  });
  expect(
    await screen.findByRole("heading", { name: "Join Vale" }),
  ).toBeTruthy();
  expect(await button("Continue as sample user")).toBeTruthy();
  await user.click(await button("Continue with GitHub"));
  expect(fetch).toHaveBeenCalledWith(
    "/api/auth/sign-in/social",
    expect.objectContaining({
      body: JSON.stringify({ provider: "github", callbackURL: "/join/token" }),
    }),
  );
});
test("joins a workspace", async () => {
  const { user } = open("/join/token", {
    "POST invites/token/accept": workspace,
  });
  await user.click(await button("Join"));
  expect(await screen.findByText("No skills yet.")).toBeTruthy();
});
test("join displays a workspace conflict", async () => {
  const { user } = open("/join/token", {
    "POST invites/token/accept": Response.json(
      { message: "You already belong to Ridge." },
      { status: 409 },
    ),
  });
  await user.click(await button("Join"));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "You already belong to Ridge.",
  );
});
test("invalid invite", async () => {
  open("/join/token", {
    "invites/token": Response.json(
      { message: "Invite not found." },
      { status: 404 },
    ),
  });
  expect(
    await screen.findByText("This invite link is no longer valid."),
  ).toBeTruthy();
});
test("shares with each subject, changes a level and removes access", async () => {
  const { user, fetch, routes } = open("/skills/review");
  await user.click(await button("Share"));
  const grants: {
    id: string;
    kind: string;
    name: string;
    detail: string;
    level: string;
  }[] = [];
  for (const [id, kind, name, label] of [
    ["b", "user", "Ash Vale", "Ash Vale"],
    ["t", "team", "Design", "Design"],
    ["w", "workspace", "Vale", "Everyone at Vale"],
  ]) {
    await user.type(screen.getByLabelText("Add a person or team"), label);
    grants.push({ id, kind, name, detail: kind, level: "use" });
    routes["PUT skills/review/access"] = { ...permission, grants };
    await user.click(await button(label));
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/skills/review/access",
      expect.objectContaining({
        body: JSON.stringify({
          grants: grants.map(({ kind, id, level }) => ({ kind, id, level })),
        }),
      }),
    );
  }
  await user.click(screen.getAllByRole("button", { name: "Can use" })[0]);
  grants[0].level = "edit";
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Can edit" }),
  );
  await user.click(await button("Can edit"));
  grants.shift();
  await user.click(
    await screen.findByRole("menuitem", { name: "Remove access" }),
  );
  await user.click(await button("Done"));
  expect(screen.queryByText("Ash Vale")).toBeNull();
  expect(screen.getByText("Everyone at Vale")).toBeTruthy();
});
test.each(["use", "edit"])("skill actions for %s access", async (level) => {
  const { user } = open("/skills/review", {
    "skills/review/access": {
      ...permission,
      level,
      canChangeAccess: level === "edit",
      canDelete: false,
    },
  });
  await screen.findByText("Only you");
  expect(!!screen.queryByRole("button", { name: "Edit" })).toBe(
    level === "edit",
  );
  expect(!!screen.queryByRole("button", { name: "Share" })).toBe(
    level === "edit",
  );
  await user.click(await button("More"));
  expect(
    (await screen.findByRole("menuitem", { name: "Download" })).getAttribute(
      "href",
    ),
  ).toBe("/api/skills/review/download");
  expect(
    screen.getByRole("menuitem", { name: "Download" }).hasAttribute("download"),
  ).toBe(true);
  expect(screen.queryByText("Delete skill")).toBeNull();
});
test("confirms before deleting a skill", async () => {
  const { user, fetch } = open("/skills/review", {
    "DELETE skills/review": {},
  });
  await user.click(await button("More"));
  await user.click(
    await screen.findByRole("menuitem", { name: "Delete skill" }),
  );
  expect(
    await screen.findByRole("dialog", { name: "Delete review?" }),
  ).toBeTruthy();
  await user.click(await button("Delete"));
  expect(await screen.findByText("No skills yet.")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/skills/review",
    expect.objectContaining({ method: "DELETE" }),
  );
});
test("shared list summarizes each audience", async () => {
  open("/shared", {
    "skills?shared=me": [
      { ...detail, sharedWith: { workspace: false, teams: 0, people: 0 } },
      {
        ...detail,
        name: "notes",
        sharedWith: { workspace: true, teams: 1, people: 2 },
      },
      {
        ...detail,
        name: "plan",
        sharedWith: { workspace: false, teams: 1, people: 2 },
      },
    ],
  });
  await screen.findByRole("columnheader", { name: "Shared with" });
  for (const text of ["Only you", "Everyone", "1 team, 2 people"])
    expect(screen.getByRole("cell", { name: text })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "New skill" })).toBeNull();
});
test("empty shared list", async () => {
  open("/shared", { "skills?shared=me": [] });
  expect(
    await screen.findByText("Nothing has been shared with you yet."),
  ).toBeTruthy();
});
test("compares versions, undoes the live version and restores a selection", async () => {
  const first = {
    ...detail,
    number: 1,
    files: [{ path: "guide.md", content: "Keep\nBefore\n" }],
  };
  const second = {
    ...first,
    number: 2,
    message: "Revise",
    authorAgent: "agent",
    files: [{ path: "guide.md", content: "Keep\nAfter\n" }],
  };
  const path = "skills/review/versions";
  const { user, routes, fetch } = open("/skills/review", {
    [path]: [second, first],
    [path + "/1"]: first,
    [path + "/2"]: second,
    "POST skills/review/restore": detail,
  });
  await user.click(await screen.findByRole("tab", { name: "History" }));
  expect(await screen.findByText("1 line changed")).toBeTruthy();
  expect(screen.getByText("Live")).toBeTruthy();
  expect(screen.getByText(/Fern's agent/)).toBeTruthy();
  expect(screen.getByText("Before").textContent).toBe("−Before");
  expect(screen.getByText("After").textContent).toBe("+After");
  const third = { ...first, number: 3, message: "Restore v1" };
  routes[path] = [third, second, first];
  routes[path + "/3"] = third;
  await user.click(await button("Undo"));
  await screen.findByText("v3 compared with v2");
  await user.click(await button("v1 · Create"));
  expect(await screen.findByText("2 lines added")).toBeTruthy();
  await user.click(await button("Restore"));
  await screen.findByText("v3 compared with v2");
  expect(
    fetch.mock.calls.filter(
      ([url, opts]) =>
        url.endsWith("/restore") &&
        opts.body === JSON.stringify({ version: 1 }),
    ),
  ).toHaveLength(2);
});
test("enables, copies and disables the public link", async () => {
  const { user, routes } = open("/skills/review", {
    "PUT skills/review/link": { token: "sample" },
  });
  await user.click(await button("Share"));
  await user.click(await button("Off"));
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Can view" }),
  );
  await user.click(await button("Copy link"));
  await button("Copied");
  expect(await navigator.clipboard.readText()).toBe(
    location.origin + "/s/sample",
  );
  routes["PUT skills/review/link"] = { token: null };
  await user.click(await button("Can view"));
  await user.click(
    await screen.findByRole("menuitemcheckbox", { name: "Off" }),
  );
  await button("Off");
  expect(screen.queryByText("Copy link")).toBeNull();
});
test("opens public files and the public download without a session", async () => {
  const { user, fetch } = open("/s/sample", {
    "public/skills/sample": {
      ...detail,
      files: [
        { path: "SKILL.md", content: "Review" },
        { path: "example.txt", content: "Example file" },
      ],
    },
  });
  await user.click(await button("example.txt"));
  expect(screen.getByText("Example file")).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "Download" }).getAttribute("href"),
  ).toBe("/api/public/skills/sample/download");
  expect(
    screen.getByRole("link", { name: "Download" }).hasAttribute("download"),
  ).toBe(true);
  expect(fetch.mock.calls.map(([path]) => path)).toEqual([
    "/api/public/skills/sample",
  ]);
});
test("shows an expired public link", async () => {
  open("/s/expired", {
    "public/skills/expired": Response.json({}, { status: 404 }),
  });
  expect(await screen.findByText("This link is no longer valid.")).toBeTruthy();
});
const bundle = {
  name: "bundle",
  description: "Group of skills",
  level: "edit",
  skills: [],
  canDelete: true,
};
test("creates a stack, adds skills, shares it and deletes it", async () => {
  const { user, fetch, routes } = open("/", {
    stacks: [],
    "POST stacks": bundle,
    "stacks/bundle": bundle,
    "stacks/bundle/access": permission,
    skills: [{ ...detail, access: "edit" }],
    "PUT stacks/bundle": { ...bundle, skills: [detail] },
    "DELETE stacks/bundle": {},
  });
  await user.click(await button("New stack"));
  await user.type(screen.getByLabelText("Name"), "bundle");
  await user.type(screen.getByLabelText("Description"), bundle.description);
  routes.stacks = [bundle];
  await user.click(await button("Create"));
  await screen.findByText("No skills in this stack yet.");
  expect(
    screen.getByRole("link", { name: "bundle", current: "page" }),
  ).toBeTruthy();
  await user.click(await button("Add skills"));
  await user.click(await screen.findByLabelText("review"));
  await user.click(await button("Save"));
  await screen.findByRole("row", { name: /review/ });
  expect(fetch).toHaveBeenCalledWith(
    "/api/stacks/bundle",
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ skills: ["review"] }),
    }),
  );
  await user.click(await button("Share"));
  await screen.findByRole("dialog", { name: "Share bundle" });
  expect(screen.queryByText("Anyone with the link")).toBeNull();
  await user.click(await button("Done"));
  await user.click(await button("More"));
  await user.click(
    await screen.findByRole("menuitem", { name: "Delete stack" }),
  );
  await screen.findByText("This removes the stack. Its skills stay.");
  routes.stacks = [];
  await user.click(await button("Delete"));
  await screen.findByRole("heading", { name: "All skills" });
  expect(fetch).toHaveBeenCalledWith(
    "/api/stacks/bundle",
    expect.objectContaining({ method: "DELETE" }),
  );
});
test("opens a use-only stack from the sidebar", async () => {
  const { user } = open("/", {
    stacks: [bundle],
    "stacks/bundle": {
      ...bundle,
      level: "use",
      canDelete: false,
      skills: [detail],
    },
    "stacks/bundle/access": {
      ...permission,
      level: "use",
      canDelete: false,
      canChangeAccess: false,
    },
  });
  await user.click(await screen.findByRole("link", { name: "bundle" }));
  await screen.findByRole("row", { name: /review/ });
  for (const name of ["Add skills", "Share", "More"])
    expect(screen.queryByRole("button", { name })).toBeNull();
});
