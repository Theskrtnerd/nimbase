import { createContext, useContext, type ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { IconButton } from "./ui/icon-button";
export const SidebarState = createContext<{
  open: boolean;
  expand: () => void;
} | null>(null);
export function PageHeader({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  const sidebar = useContext(SidebarState);
  return (
    <header className="border-line-soft flex h-12 items-center gap-2 border-b px-6">
      {sidebar && !sidebar.open && (
        <IconButton aria-label="Expand sidebar" onClick={sidebar.expand}>
          <PanelLeft />
        </IconButton>
      )}
      {typeof children === "string" ? (
        <h1 className="text-lead font-medium">{children}</h1>
      ) : (
        children
      )}
      {actions && <div className="ml-auto">{actions}</div>}
    </header>
  );
}
