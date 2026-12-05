import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { Welcome } from "../../web/pages/welcome";
import { PromptCopy } from "../../web/components/prompt-copy";
import { AgentChooser } from "../../web/components/connect-dialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("failed clipboard access exposes the full prompt for manual copying", async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
    new Error("Denied"),
  );
  render(<PromptCopy prompt="Use the team's release checklist." />);
  await user.click(screen.getByRole("button", { name: "Copy prompt" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  const prompt = screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: "Prompt to copy manually",
  });
  expect(prompt.value).toBe("Use the team's release checklist.");
  await user.click(prompt);
  expect(prompt.selectionEnd).toBe(prompt.value.length);
  expect(screen.queryByText(/Copied —/)).toBeNull();
});

test("agent tabs work from the keyboard", async () => {
  const user = userEvent.setup();
  render(<AgentChooser />);
  screen.getByRole("tab", { name: "Coding agents" }).focus();
  await user.keyboard("{ArrowRight}");
  expect(
    screen.getByRole("tab", { name: "AI chat" }).getAttribute("aria-selected"),
  ).toBe("true");
  expect(screen.getByRole("button", { name: /^ChatGPT/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Codex/ })).toBeNull();
});

test("welcome reports an actual skill load without claiming a completed task", async () => {
  let latestUse: null | { name: string; agent: string; usedAt: string } = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ connected: true, latestUse })),
  );
  render(
    <MemoryRouter>
      <Welcome />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Agent connected")).toBeTruthy();
  expect(screen.queryByText("Skill loaded")).toBeNull();
  latestUse = {
    name: "release-checklist",
    agent: "Sample Agent",
    usedAt: "2025-01-01T00:00:00Z",
  };
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(await screen.findByText("Skill loaded")).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "release-checklist" })
      .getAttribute("href"),
  ).toBe("/skills/release-checklist");
  expect(screen.getByText(/Latest recorded load/)).toBeTruthy();
  expect(screen.queryByText(/task complete/i)).toBeNull();
});

test("welcome recovers from failed activity checks without losing the selected task", async () => {
  const user = userEvent.setup();
  let failing = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      failing
        ? Response.json({ message: "Unavailable" }, { status: 503 })
        : Response.json({ connected: true, latestUse: null }),
    ),
  );
  render(
    <MemoryRouter>
      <Welcome />
    </MemoryRouter>,
  );
  await user.click(
    await screen.findByRole("radio", { name: "Use my instructions" }),
  );
  failing = true;
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(await screen.findByRole("alert")).toBeTruthy();
  failing = false;
  await user.click(screen.getByRole("button", { name: "Retry" }));
  await act(async () => {});
  expect(screen.queryByRole("alert")).toBeNull();
  expect(
    screen
      .getByRole("radio", { name: "Use my instructions" })
      .getAttribute("aria-checked"),
  ).toBe("true");
});
