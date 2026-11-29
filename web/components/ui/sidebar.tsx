import type { ComponentProps, ReactNode } from "react";
import { Slot } from "radix-ui";
import { cn } from "../../lib/cn";
import { ChevronDown, Plus } from "lucide-react";
import { useId, useState } from "react";
export function Sidebar({
  collapsed,
  className,
  ...props
}: ComponentProps<"aside"> & { collapsed?: boolean }) {
  return (
    <aside
      className={cn(
        collapsed ? "w-14 items-center" : "w-sidebar",
        "border-line-soft bg-sidebar flex h-full shrink-0",
        "flex-col border-r px-2 pt-2.5 pb-2",
        className,
      )}
      {...props}
    />
  );
}
export function SidebarHeader({
  className,
  ...props
}: ComponentProps<"header">) {
  return (
    <header
      className={cn(
        "mb-3 flex h-9 items-center justify-between pr-0.5 pl-2",
        className,
      )}
      {...props}
    />
  );
}
export function SidebarFooter({
  className,
  ...props
}: ComponentProps<"footer">) {
  return <footer className={cn("mt-auto py-2", className)} {...props} />;
}

export function SidebarGroup({
  caption,
  children,
  className,
  ...props
}: ComponentProps<"section"> & { caption?: string }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section className={cn("py-2", className)} {...props}>
      {caption && (
        <button
          type="button"
          aria-controls={id}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="text-caption text-ink-faint flex h-6.5 items-center gap-1 px-2.5 font-medium"
        >
          {caption}
          <ChevronDown className={cn("size-3", !open && "-rotate-90")} />
        </button>
      )}
      <div id={id} hidden={Boolean(caption) && !open}>
        {children}
      </div>
    </section>
  );
}
export function SidebarItem({
  asChild,
  active,
  icon,
  meta,
  children,
  className,
  ...props
}: ComponentProps<"a"> & {
  asChild?: boolean;
  active?: boolean;
  icon: ReactNode;
  meta?: ReactNode;
}) {
  const Component = asChild ? Slot.Root : "a";
  return (
    <Component
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-row hover:bg-sub flex h-8 items-center gap-2.5 px-2.5 [&_svg]:size-4",
        active && "bg-accent-tint hover:bg-accent-tint [&_svg]:text-accent",
        className,
      )}
      {...props}
    >
      {icon}
      {asChild ? (
        <Slot.Slottable>{children}</Slot.Slottable>
      ) : (
        <span className="min-w-0 flex-1 truncate">{children}</span>
      )}
      {meta && (
        <span className="text-caption text-ink-faint ml-auto">{meta}</span>
      )}
    </Component>
  );
}
export function SidebarAdd({
  children,
  className,
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "rounded-row text-ink-faint hover:bg-sub flex h-8 w-full items-center gap-2.5 px-2.5",
        className,
      )}
      {...props}
    >
      <Plus className="size-4" />
      {children}
    </button>
  );
}
