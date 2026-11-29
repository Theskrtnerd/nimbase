import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
test("sidebar follows navigation and reopens on the current page", async () => {
  const { App } = await import("../../web/app");
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe(
    "All skills",
  );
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
