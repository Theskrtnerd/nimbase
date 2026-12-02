import { useNavigate } from "react-router";
import { useState, type ReactNode } from "react";
import { LifeBuoy, ChevronsUpDown, Layers, PanelLeft } from "lucide-react";
import { views, workspace } from "../components/app-shell";
import {
  Sidebar,
  SidebarHeader,
  SidebarItem,
  SidebarGroup,
  SidebarAdd,
  SidebarFooter,
} from "../components/ui/sidebar";
import { IconButton } from "../components/ui/icon-button";
import { ClaudeLogo, CursorLogo, OpenAILogo } from "../components/agent-logos";
export function PreviewShell({
  title,
  action,
  active = "All skills",
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  active?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);
  const toggle = (
    <IconButton
      aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
      onClick={() => setOpen(!open)}
    >
      <PanelLeft />
    </IconButton>
  );
  function links(items: typeof views | typeof workspace) {
    return items.map(([path, label, Icon]) => (
      <SidebarItem
        key={path}
        href={
          path === "/"
            ? "/preview/skills"
            : path === "/people"
              ? "/preview/people"
              : path
        }
        active={active === label}
        icon={<Icon />}
      >
        {label}
      </SidebarItem>
    ));
  }
  return (
    <div className="flex h-dvh">
      {open && (
        <Sidebar>
          <SidebarHeader>
            <img alt="Nimbase" src="/mark.svg" className="mr-auto size-6" />
            {toggle}
          </SidebarHeader>
          <SidebarGroup>{links(views)}</SidebarGroup>
          <SidebarGroup caption="Stacks">
            {["eng-starter", "on-call"].map((name) => (
              <SidebarItem
                key={name}
                href={name === "eng-starter" ? "/preview/stack" : undefined}
                active={active === name}
                icon={<Layers />}
              >
                {name}
              </SidebarItem>
            ))}
            <SidebarAdd>New stack</SidebarAdd>
          </SidebarGroup>
          <SidebarGroup caption="Workspace">{links(workspace)}</SidebarGroup>
          <SidebarGroup caption="Agents">
            {(
              [
                ["Claude Code", "2h ago", ClaudeLogo],
                ["ChatGPT", "Yesterday", OpenAILogo],
                ["Cursor", "6d ago", CursorLogo],
              ] as const
            ).map(([name, time, Logo]) => (
              <SidebarItem key={name} icon={<Logo />} meta={time}>
                {name}
              </SidebarItem>
            ))}
            <SidebarAdd onClick={() => navigate("/preview/connect")}>
              Connect an agent
            </SidebarAdd>
          </SidebarGroup>
          <SidebarFooter className="grid gap-2">
            <SidebarItem className="text-ink-soft" icon={<LifeBuoy />}>
              Feedback
            </SidebarItem>
            <hr className="border-line-soft" />
            <div className="flex items-center justify-between px-2.5 py-2">
              <div>
                Callum Fraser
                <div className="text-label text-ink-faint">Brackenmoor</div>
              </div>
              <ChevronsUpDown className="size-4" />
            </div>
          </SidebarFooter>
        </Sidebar>
      )}
      <main className="min-w-0 flex-1 overflow-auto">
        <header className="border-line-soft flex h-12 items-center gap-3 border-b px-6">
          {!open && toggle}
          <div className="text-lead flex-1 font-medium">{title}</div>
          {action}
        </header>
        {children}
      </main>
    </div>
  );
}
