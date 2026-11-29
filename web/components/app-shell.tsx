import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  Contact,
  LayoutGrid,
  PanelLeft,
  Settings,
  UserRound,
  UsersRound,
} from "lucide-react";
import {
  Sidebar,
  SidebarGroup,
  SidebarHeader,
  SidebarItem,
} from "./ui/sidebar";
import { IconButton } from "./ui/icon-button";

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
  const [open, setOpen] = useState(true);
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
          </nav>
        </Sidebar>
      )}
      <main className="min-w-0 flex-1">
        <header className="border-line-soft flex h-12 items-center gap-3 border-b px-6">
          {!open && toggle}
          <Outlet />
        </header>
      </main>
    </div>
  );
}
