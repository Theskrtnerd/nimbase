import { z } from "zod";
import { SidebarState } from "./page-header";
import { agents } from "../../shared/skills";
import { request, ago, useResource } from "../lib/api";
import { ConnectDialog } from "./connect-dialog";
import { AgentLogo } from "./agent-logos";
import { useTheme, setTheme } from "../lib/theme";
import { Account } from "../session";
import {
  Menu,
  MenuTrigger,
  MenuItem,
  MenuLabel,
  MenuCaption,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuContent,
} from "./ui/menu";
import { SidebarFooter } from "./ui/sidebar";
import { useContext, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import {
  ChevronsUpDown,
  Contact,
  Monitor,
  Sun,
  Moon,
  LogOut,
  LayoutGrid,
  PanelLeft,
  Settings,
  UserRound,
  UsersRound,
} from "lucide-react";
import {
  Sidebar,
  SidebarGroup,
  SidebarAdd,
  SidebarHeader,
  SidebarItem,
} from "./ui/sidebar";
import { IconButton } from "./ui/icon-button";
import { Button } from "./ui/button";

export const views = [
  ["/", "All skills", LayoutGrid],
  ["/created", "Created by me", UserRound],
  ["/shared", "Shared with me", UsersRound],
] as const;
export const workspace = [
  ["/people", "People", Contact],
  ["/settings", "Settings", Settings],
] as const;

export function AppShell() {
  const theme = useTheme();
  const account = useContext(Account)!;
  const [open, setOpen] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [revision, setRevision] = useState(0);
  const { data } = useResource("agents", agents, revision);
  const [error, setError] = useState("");
  const { pathname } = useLocation();
  const toggle = (
    <IconButton
      aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
      onClick={() => setOpen(!open)}
    >
      <PanelLeft />
    </IconButton>
  );
  const links = (items: typeof views | typeof workspace) =>
    items.map(([to, label, Icon]) => (
      <SidebarItem key={to} asChild icon={<Icon />} active={pathname === to}>
        <NavLink end to={to}>
          {label}
        </NavLink>
      </SidebarItem>
    ));
  return (
    <div className="flex h-dvh">
      {open && (
        <Sidebar>
          <SidebarHeader>
            <img src="/mark.svg" className="size-6" alt="Nimbase" />
            {toggle}
          </SidebarHeader>
          <nav>
            <SidebarGroup>{links(views)}</SidebarGroup>
            <SidebarGroup caption="Workspace">{links(workspace)}</SidebarGroup>
            <SidebarGroup caption="Agents">
              {data?.map(({ name, lastUsedAt }) => (
                <Menu key={name}>
                  <MenuTrigger asChild>
                    <SidebarItem
                      asChild
                      icon={<AgentLogo name={name} />}
                      meta={ago(lastUsedAt)}
                    >
                      <Button
                        variant="bare"
                        className="w-full justify-start font-normal"
                      >
                        {name}
                      </Button>
                    </SidebarItem>
                  </MenuTrigger>
                  <MenuContent width="sm" align="start">
                    <MenuItem
                      danger
                      onSelect={async () => {
                        try {
                          await request(
                            "agents/" + encodeURIComponent(name),
                            z.null(),
                            "DELETE",
                          );
                          setRevision((v) => v + 1);
                          setError("");
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      Disconnect
                    </MenuItem>
                  </MenuContent>
                </Menu>
              ))}
              <SidebarAdd onClick={() => setConnecting(true)}>
                Connect an agent
              </SidebarAdd>
            </SidebarGroup>
          </nav>
          <SidebarFooter>
            <Menu>
              <MenuTrigger asChild>
                <Button
                  variant="bare"
                  className="rounded-row hover:bg-sub data-[state=open]:bg-sub text-ink h-auto w-full justify-between px-2.5 py-2 text-left font-normal"
                >
                  <span>
                    {account.session.user?.name}
                    <span className="text-label text-ink-faint block">
                      {account.session.workspace?.name}
                    </span>
                  </span>
                  <ChevronsUpDown />
                </Button>
              </MenuTrigger>
              <MenuContent side="top" align="start">
                <MenuLabel>
                  <span className="block truncate">
                    {account.session.user?.name}
                  </span>
                  <span className="text-caption text-ink-faint block truncate font-normal">
                    {account.session.user?.email}
                  </span>
                </MenuLabel>
                <MenuSeparator />
                <MenuItem asChild>
                  <Link to="/settings">
                    <Settings />
                    Settings
                  </Link>
                </MenuItem>
                <MenuSeparator />
                <MenuCaption>Appearance</MenuCaption>
                <MenuRadioGroup
                  aria-label="Appearance"
                  value={theme}
                  onValueChange={setTheme}
                >
                  {(
                    [
                      ["system", "System", Monitor],
                      ["light", "Light", Sun],
                      ["dark", "Dark", Moon],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <MenuRadioItem
                      key={value}
                      value={value}
                      onSelect={(event) => event.preventDefault()}
                    >
                      <Icon />
                      {label}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
                <MenuSeparator />
                <MenuItem onSelect={account.signOut}>
                  <LogOut />
                  Sign out
                </MenuItem>
              </MenuContent>
            </Menu>
          </SidebarFooter>
        </Sidebar>
      )}
      {connecting && (
        <ConnectDialog
          onClose={() => {
            setConnecting(false);
            setRevision((value) => value + 1);
          }}
        />
      )}
      <main className="relative min-w-0 flex-1 overflow-auto">
        <SidebarState.Provider value={{ open, expand: () => setOpen(true) }}>
          <Outlet />
        </SidebarState.Provider>
        {error && <p role="alert">{error}</p>}
      </main>
    </div>
  );
}
