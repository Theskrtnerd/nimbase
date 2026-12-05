import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { App } from "../../web/app";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const signedIn = {
  user: { id: "person", name: "Lena", email: "lena@spruce.example" },
  workspace: null,
  legal: null,
  providers: [],
  devSignIn: false,
  emailLink: "log",
};

function mount(offer?: { id: string; name: string }) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (path: string, options?: RequestInit) => {
    if (path === "/api/session") return Response.json({ ...signedIn, offer });
    if (path.startsWith("/api/consent"))
      return Response.json({ name: "Test agent", host: "localhost:9911" });
    const body = JSON.parse(String(options?.body ?? "{}"));
    calls.push({ path, body });
    if (path === "/api/workspaces" || path === "/api/workspaces/join")
      return Response.json({
        id: "space",
        name: offer?.name ?? body.name,
        role: "admin",
      });
    return Response.json(
      { message: "Sign-in could not finish. Retry." },
      { status: 503 },
    );
  });
  render(
    <MemoryRouter initialEntries={["/consent"]}>
      <App />
    </MemoryRouter>,
  );
  return calls;
}

test("a new person creates their workspace at consent and retry keeps it", async () => {
  const calls = mount();
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Connect Test agent" });
  expect(
    screen.queryByRole("heading", { name: "Name your workspace" }),
  ).toBeNull();
  const input = screen.getByLabelText("Workspace name");
  await user.clear(input);
  expect(
    (screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await user.type(input, "Spruce");
  await user.click(screen.getByRole("button", { name: "Allow" }));
  await screen.findByRole("alert");
  expect(calls[0]).toEqual({
    path: "/api/workspaces",
    body: { name: "Spruce" },
  });
  expect(
    screen.getByText(
      "Test agent will be able to read and change your skills in Spruce.",
    ),
  ).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Allow" }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.path === "/api/auth/oauth2/consent"),
    ).toHaveLength(2),
  );
  expect(calls.filter((call) => call.path === "/api/workspaces")).toHaveLength(
    1,
  );
});

test("cancelling consent never creates a workspace", async () => {
  const calls = mount();
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Connect Test agent" });
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await screen.findByRole("alert");
  expect(calls).toHaveLength(1);
  expect(calls[0].body.accept).toBe(false);
});

test("an offered team can be joined directly while allowing the agent", async () => {
  const calls = mount({ id: "team", name: "Spruce" });
  const user = userEvent.setup();
  await screen.findByRole("radio", { name: "Join Spruce" });
  expect(screen.queryByLabelText("Workspace name")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Allow" }));
  await screen.findByRole("alert");
  expect(calls[0]).toEqual({
    path: "/api/workspaces/join",
    body: { id: "team" },
  });
});

test("recovers a workspace saved before its response was lost", async () => {
  let created = false;
  let attempts = 0;
  let decisions = 0;
  vi.stubGlobal("fetch", async (path: string) => {
    if (path === "/api/session")
      return Response.json({
        ...signedIn,
        workspace: created
          ? { id: "space", name: "Spruce", role: "admin" }
          : null,
      });
    if (path.startsWith("/api/consent"))
      return Response.json({ name: "Test agent", host: "localhost:9911" });
    if (path === "/api/workspaces") {
      attempts++;
      created = true;
      throw new TypeError("Network response lost");
    }
    decisions++;
    return Response.json({ message: "Decision retry test" }, { status: 503 });
  });
  render(
    <MemoryRouter initialEntries={["/consent"]}>
      <App />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Allow" }));
  await screen.findByText(
    "Test agent will be able to read and change your skills in Spruce.",
  );
  await user.click(screen.getByRole("button", { name: "Allow" }));
  await screen.findByText("Decision retry test");
  expect(attempts).toBe(1);
  expect(decisions).toBe(1);
});
