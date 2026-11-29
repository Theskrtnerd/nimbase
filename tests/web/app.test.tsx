import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
  expect(screen.getByRole("heading", { name: "People" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
  expect(screen.queryByRole("navigation")).toBeNull();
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
    const { container } = render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    expect(container.childElementCount).toBe(0);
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
  expect(screen.getByText("Return to localhost:9911")).toBeTruthy();
  for (const name of ["Allow", "Cancel"])
    expect(screen.getByRole("button", { name })).toBeTruthy();
});
