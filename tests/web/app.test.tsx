import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
test("sidebar follows navigation and reopens on the current page", async () => {
  const { App } = await import("../../web/app");
  serve(session);
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
  expect(
    (await screen.findByRole("link", { current: "page" })).textContent,
  ).toBe("All skills");
  await user.click(screen.getByRole("link", { name: "People" }));
  expect(
    await screen.findByRole("cell", { name: "Callum Fraser (you)" }),
  ).toBeTruthy();
  expect(screen.queryByLabelText("Expand sidebar")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
  expect(screen.getByLabelText("Expand sidebar").closest("aside")).toBeTruthy();
  expect(screen.getByRole("link", { name: "People" }).textContent).toBe("");
  await user.click(screen.getByRole("button", { name: "Account" }));
  expect(await screen.findByText("Sign out")).toBeTruthy();
  await user.keyboard("{Escape}");
  cleanup();
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
  await screen.findByLabelText("Expand sidebar");
  await user.click(screen.getByRole("link", { name: "People" }));
  await user.click(screen.getByRole("button", { name: "Expand sidebar" }));
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe(
    "People",
  );
});
test.each(["/components", "/preview/skills"])(
  "production omits %s",
  async (path) => {
    vi.stubEnv("DEV", false);
    vi.resetModules();
    const { App } = await import("../../web/app");
    serve(session);
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "Page not found" }),
    ).toBeTruthy();
  },
);

const workspace = { id: "workspace", name: "Brackenmoor", role: "admin" };
const session = {
  user: {
    id: "callum",
    name: "Callum Fraser",
    email: "callum@brackenmoor.example",
  },
  workspace,
  providers: [],
  emailLink: "log",
  devSignIn: false,
};
const detail = {
  name: "draft",
  description: "Prepare notes",
  instructions: "# Notes",
  version: 1,
  authorName: "Callum Fraser",
  authorAgent: null,
  createdAt: new Date().toISOString(),
  message: "Create skill",
  files: [
    { path: "SKILL.md", content: "" },
    { path: "example.txt", content: "Meeting agenda" },
  ],
};
function serve(login: unknown, rows: unknown[] = []) {
  const fetch = vi.fn(async (path: string, options: RequestInit) => {
    if (path === "/api/people")
      return Response.json([{ ...session.user, role: "admin" }]);
    if (path === "/api/auth/sign-out") {
      login = { ...session, user: null, workspace: null };
      return Response.json({ success: true });
    }
    if (path === "/api/agents")
      return Response.json([
        { name: "Claude Code", lastUsedAt: new Date().toISOString() },
      ]);
    if (path === "/api/session") return Response.json(login);
    if (path === "/api/workspaces") return Response.json(workspace);
    if (path === "/api/skills" && options.method === "GET")
      return Response.json(rows);
    if (path === "/api/skills" || path === "/api/skills/draft")
      return Response.json(detail);
    throw Error("Unexpected request " + path);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
async function open() {
  const { App } = await import("../../web/app");
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
test("lists configured sign-in providers", async () => {
  serve({ ...session, user: null, workspace: null, providers: ["github"] });
  await open();
  expect(
    await screen.findByRole("button", { name: "Continue with GitHub" }),
  ).toBeTruthy();
  expect(screen.queryByText("Continue with Google")).toBeNull();
});
test("creates a workspace and lists its skills", async () => {
  const fetch = serve({ ...session, workspace: null }, [detail]);
  const user = await open();
  await user.type(await screen.findByRole("textbox"), "Brackenmoor");
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(await screen.findByRole("link", { name: "draft" })).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/workspaces",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ name: "Brackenmoor" }),
    }),
  );
});
test("creates the first skill, reads markdown and switches files", async () => {
  const fetch = serve(session);
  const user = await open();
  expect(await screen.findByText("No skills yet.")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "New skill" }));
  await user.type(screen.getByLabelText("Name"), "draft");
  await user.type(screen.getByLabelText("Description"), "Prepare notes");
  await user.type(screen.getByLabelText("Instructions"), "# Notes");
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(await screen.findByRole("heading", { name: "Notes" })).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/skills",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        name: "draft",
        description: "Prepare notes",
        instructions: "# Notes",
        files: [],
      }),
    }),
  );
  await user.click(screen.getByRole("button", { name: "example.txt" }));
  expect(screen.getByText("Meeting agenda")).toBeTruthy();
});
test("consent identifies the client, workspace and return host", async () => {
  const { App } = await import("../../web/app");
  vi.stubGlobal("fetch", async (path: string) =>
    Response.json(
      path === "/api/session"
        ? session
        : { name: "Claude Code", host: "localhost:9911" },
    ),
  );
  render(
    <MemoryRouter initialEntries={["/consent"]}>
      <App />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("heading", { name: "Connect Claude Code" }),
  ).toBeTruthy();
  expect(
    screen.getByText(
      "Claude Code will be able to read and change your skills in Brackenmoor.",
    ),
  ).toBeTruthy();
  expect(screen.getByText("Returns to localhost:9911")).toBeTruthy();
  for (const name of ["Allow", "Cancel"])
    expect(screen.getByRole("button", { name })).toBeTruthy();
});

test("connects each agent from the sidebar using the current origin", async () => {
  const fetch = serve(session);
  const user = await open();
  expect(await screen.findByText("Claude Code")).toBeTruthy();
  expect(screen.getByText("Just now")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Connect an agent" }));
  const address = location.origin + "/mcp";
  expect(
    screen.getByText("claude mcp add --transport http nimbase " + address),
  ).toBeTruthy();
  for (const name of ["Claude *Web", "ChatGPT", "Codex", "Other agent"]) {
    await user.click(
      screen.getByRole("radio", { name: new RegExp("^" + name) }),
    );
    const value =
      name === "Codex" ? "codex mcp add nimbase --url " + address : address;
    expect(screen.getByText(value)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe(value);
  }
  const launch = vi.spyOn(window, "open").mockReturnValue(null);
  await user.click(screen.getByRole("radio", { name: /^Claude *Web/ }));
  await user.click(screen.getByRole("button", { name: "Add to Claude" }));
  const claude = new URL(String(launch.mock.calls[0][0]));
  expect(claude.origin + claude.pathname).toBe(
    "https://claude.ai/customize/connectors",
  );
  expect(Object.fromEntries(claude.searchParams)).toEqual({
    modal: "add-custom-connector",
    connectorName: "Nimbase",
    connectorUrl: address,
  });
  launch.mockClear();
  await user.click(screen.getByRole("radio", { name: /^Cursor/ }));
  expect(screen.getByText(location.origin + "/mcp")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Add to Cursor" }));
  const link = new URL(String(launch.mock.calls[0][0]));
  expect(link.protocol + "//" + link.host + link.pathname).toBe(
    "cursor://anysphere.cursor-deeplink/mcp/install",
  );
  expect(link.searchParams.get("name")).toBe("nimbase");
  expect(JSON.parse(atob(link.searchParams.get("config")!))).toEqual({
    url: address,
  });
  launch.mockRestore();
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(
    fetch.mock.calls.filter(([path]) => path === "/api/agents"),
  ).toHaveLength(2);
});

test("signs out before naming a workspace", async () => {
  serve({ ...session, workspace: null });
  const user = await open();
  expect(
    await screen.findByText("Signed in as " + session.user.email),
  ).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(
    await screen.findByRole("heading", { name: "Sign in to Nimbase" }),
  ).toBeTruthy();
});

test("saves the workspace name in the sidebar", async () => {
  const fetch = serve(session);
  const user = await open();
  await user.click(await screen.findByRole("link", { name: "Settings" }));
  const name = screen.getByLabelText("Workspace name");
  await user.clear(name);
  await user.type(name, "Brackenmoor East");
  fetch.mockResolvedValueOnce(
    Response.json({ ...workspace, name: "Brackenmoor East" }),
  );
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Brackenmoor East")).toBeTruthy();
});

test("disconnects an agent from its sidebar menu", async () => {
  const fetch = serve(session);
  const user = await open();
  await user.click(await screen.findByRole("button", { name: /Claude Code/ }));
  fetch
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json([]));
  await user.click(screen.getByRole("menuitem", { name: "Disconnect" }));
  expect(fetch).toHaveBeenCalledWith(
    "/api/agents/Claude%20Code",
    expect.objectContaining({ method: "DELETE" }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /Claude Code/ })).toBeNull(),
  );
});

test("account menu shows the identity and actions in order and opens Settings", async () => {
  serve(session);
  const user = await open();
  await user.click(
    await screen.findByRole("button", { name: /Callum Fraser/ }),
  );
  const menu = screen.getByRole("menu");
  expect(menu.textContent).toBe(
    session.user.name +
      session.user.email +
      "SettingsAppearanceSystemLightDarkSign out",
  );
  expect(
    Array.from(
      menu.querySelectorAll('[role^="menuitem"]'),
      (item) => item.textContent,
    ),
  ).toEqual(["Settings", "System", "Light", "Dark", "Sign out"]);
  await user.click(screen.getByRole("menuitem", { name: "Settings" }));
  expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();
});

test("account appearance persists and follows live system changes", async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  const html = readFileSync("web/index.html", "utf8");
  const script = new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector("script")!.textContent;
  const listeners = vi.spyOn(window, "addEventListener");
  localStorage.setItem("nimbase-theme", "dark");
  new Function(script)();
  const subscriptions = listeners.mock.calls.slice();
  listeners.mockRestore();
  try {
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    serve(session);
    const user = await open();
    await user.click(
      await screen.findByRole("button", { name: /Callum Fraser/ }),
    );
    const select = (name: string) =>
      user.click(screen.getByRole("menuitemradio", { name }));
    await select("Light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    await select("Dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("nimbase-theme")).toBe("dark");
    await select("System");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    media.matches = true;
    media.dispatchEvent(new Event("change"));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(
      screen.getByRole("menuitemradio", { name: "System", checked: true }),
    ).toBeTruthy();
  } finally {
    for (const [type, listener] of subscriptions)
      window.removeEventListener(type, listener);
    localStorage.removeItem("nimbase-theme");
    document.documentElement.classList.remove("dark");
  }
});

test("signs out from the account menu", async () => {
  serve(session);
  const user = await open();
  await user.click(
    await screen.findByRole("button", { name: /Callum Fraser/ }),
  );
  await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(
    await screen.findByRole("heading", { name: "Sign in to Nimbase" }),
  ).toBeTruthy();
});
