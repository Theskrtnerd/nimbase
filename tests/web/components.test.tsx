import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Segmented } from "../../web/components/ui/segmented";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsPanel,
} from "../../web/components/ui/tabs";
import {
  Menu,
  MenuTrigger,
  MenuContent,
  MenuCheckboxItem,
} from "../../web/components/ui/menu";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
} from "../../web/components/ui/dialog";
import { CommandBlock } from "../../web/components/ui/command-block";
import { SidebarGroup } from "../../web/components/ui/sidebar";
import { IconButton } from "../../web/components/ui/icon-button";
import { ChoiceCard } from "../../web/components/ui/choice-card";
import { Textarea } from "../../web/components/ui/textarea";
afterEach(cleanup);
test("ChoiceCard changes value", async () => {
  const user = userEvent.setup();
  render(
    <ChoiceCard
      aria-label="View"
      defaultValue="Skills"
      options={[{ title: "Skills" }, { title: "Stacks" }]}
    />,
  );
  const stacks = screen.getByRole("radio", { name: "Stacks" });
  await user.click(stacks);
  expect(stacks.getAttribute("aria-checked")).toBe("true");
  expect(
    screen.getByRole("radio", { name: "Skills" }).getAttribute("aria-checked"),
  ).toBe("false");
});
test("Textarea accepts typed text", async () => {
  const user = userEvent.setup();
  render(<Textarea aria-label="Instructions" />);
  const field = screen.getByRole<HTMLTextAreaElement>("textbox");
  await user.type(field, "First{Enter}Second");
  expect(field.value).toBe("First\nSecond");
});
test("Segmented changes value", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(
    <Segmented
      defaultValue="Light"
      options={["Light", "Dark"]}
      onValueChange={change}
    />,
  );
  await user.click(screen.getByText("Dark"));
  expect(change).toHaveBeenCalledWith("Dark");
});
test("Tabs switch panels", async () => {
  const user = userEvent.setup();
  render(
    <Tabs defaultValue="Files">
      <TabsList>
        <TabsTrigger value="Files">Files</TabsTrigger>
        <TabsTrigger value="History">History</TabsTrigger>
      </TabsList>
      <TabsPanel value="Files">code-review</TabsPanel>
      <TabsPanel value="History">release-notes</TabsPanel>
    </Tabs>,
  );
  await user.click(screen.getByRole("tab", { name: "History" }));
  expect(screen.getByRole("tabpanel").textContent).toBe("release-notes");
});
test("Menu selects and closes", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(
    <Menu>
      <MenuTrigger>Permissions</MenuTrigger>
      <MenuContent>
        <MenuCheckboxItem onCheckedChange={change}>Can edit</MenuCheckboxItem>
      </MenuContent>
    </Menu>,
  );
  await user.click(screen.getByRole("button"));
  await user.click(screen.getByRole("menuitemcheckbox"));
  expect(change).toHaveBeenCalledWith(true);
  expect(screen.queryByRole("menu")).toBeNull();
});
test("Dialog closes from its button and Escape", async () => {
  const user = userEvent.setup();
  render(
    <Dialog>
      <DialogTrigger>Share</DialogTrigger>
      <DialogContent title="Share code-review" />
    </Dialog>,
  );
  const open = screen.getByRole("button", { name: "Share" });
  await user.click(open);
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(open);
  expect(screen.getByRole("dialog")).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});
test("CommandBlock copies the command", async () => {
  const user = userEvent.setup();
  const command = "nimbase install code-review";
  render(<CommandBlock command={command} />);
  await user.click(screen.getByRole("button", { name: "Copy" }));
  expect(await navigator.clipboard.readText()).toBe(command);
  expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
});
test("Sidebar group collapses and expands", async () => {
  const user = userEvent.setup();
  render(
    <SidebarGroup caption="Stacks">
      <a href="/">eng-starter</a>
    </SidebarGroup>,
  );
  const group = screen.getByRole("button");
  await user.click(group);
  expect(screen.queryByRole("link")).toBeNull();
  await user.click(group);
  expect(screen.getByRole("link")).toBeTruthy();
});
test("IconButton exposes its accessible name", () => {
  render(<IconButton aria-label="Close" />);
  expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
});
