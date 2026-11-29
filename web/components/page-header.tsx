import type { ReactNode } from "react";
export function PageHeader({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="border-line-soft flex h-12 items-center gap-2 border-b px-6">
      {typeof children === "string" ? (
        <h1 className="text-lead font-medium">{children}</h1>
      ) : (
        children
      )}
      {actions && <div className="ml-auto">{actions}</div>}
    </header>
  );
}
