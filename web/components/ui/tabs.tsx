import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { Tabs as R } from "radix-ui";
export const Tabs = R.Root;
export const TabsPanel = R.Content;
export function TabsList({
  className,
  ...props
}: ComponentProps<typeof R.List>) {
  return (
    <R.List
      className={cn("border-line-soft flex gap-5 border-b", className)}
      {...props}
    />
  );
}
export function TabsTrigger({
  className,
  ...props
}: ComponentProps<typeof R.Trigger>) {
  return (
    <R.Trigger
      className={cn(
        "text-ink-soft data-[state=active]:border-accent",
        "data-[state=active]:text-ink -mb-px h-9 border-b-2",
        "border-transparent",
        className,
      )}
      {...props}
    />
  );
}
