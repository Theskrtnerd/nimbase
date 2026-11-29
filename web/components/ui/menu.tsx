import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { DropdownMenu as R } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";

export const Menu = R.Root;
export function MenuTrigger({
  children,
  asChild,
  className,
  ...props
}: ComponentProps<typeof R.Trigger>) {
  return (
    <R.Trigger
      asChild={asChild}
      className={cn(
        !asChild &&
          cn(
            "rounded-control bg-surface text-label shadow-ring",
            "inline-flex h-7 items-center gap-2 px-2",
          ),
        className,
      )}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {children}
          <ChevronDown className="size-3" />
        </>
      )}
    </R.Trigger>
  );
}
export function MenuContent({
  className,
  ...props
}: ComponentProps<typeof R.Content>) {
  return (
    <R.Portal>
      <R.Content
        sideOffset={4}
        className={cn(
          "min-w-menu rounded-card bg-surface shadow-pop z-20 p-1",
          className,
        )}
        {...props}
      />
    </R.Portal>
  );
}
const item = cn(
  "flex items-center justify-between gap-3 rounded-control",
  "px-2.5 py-1.75 outline-none data-highlighted:bg-sub",
);
export function MenuItem({
  danger,
  className,
  ...props
}: ComponentProps<typeof R.Item> & { danger?: boolean }) {
  return (
    <R.Item
      className={cn(item, danger && "text-danger", className)}
      {...props}
    />
  );
}
export function MenuCheckboxItem({
  className,
  children,
  ...props
}: ComponentProps<typeof R.CheckboxItem>) {
  return (
    <R.CheckboxItem className={cn(item, className)} {...props}>
      {children}
      <R.ItemIndicator>
        <Check className="text-accent size-3" />
      </R.ItemIndicator>
    </R.CheckboxItem>
  );
}
export function MenuSeparator({
  className,
  ...props
}: ComponentProps<typeof R.Separator>) {
  return (
    <R.Separator
      className={cn("bg-line-soft mx-1.5 my-1 h-px", className)}
      {...props}
    />
  );
}
