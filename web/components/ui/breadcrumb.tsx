import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

type Item = { label: string; mono?: boolean };
export function Breadcrumb({
  parents = [],
  current,
  className,
  ...props
}: ComponentProps<"nav"> & {
  parents?: (Item & { href: string })[];
  current: Item;
}) {
  return (
    <nav
      aria-label="Breadcrumb"
      className={cn("flex items-center gap-2", className)}
      {...props}
    >
      {parents.map((p) => (
        <span key={p.href} className="text-ink-faint flex gap-2">
          <a href={p.href} className={cn(p.mono && "font-mono")}>
            {p.label}
          </a>
          <span aria-hidden>/</span>
        </span>
      ))}
      <span aria-current="page" className={cn(current.mono && "font-mono")}>
        {current.label}
      </span>
    </nav>
  );
}
