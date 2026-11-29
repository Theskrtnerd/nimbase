import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export function Textarea({
  className,
  mono,
  ...props
}: ComponentProps<"textarea"> & { mono?: boolean }) {
  return (
    <textarea
      className={cn(
        "rounded-row border-line bg-surface",
        "placeholder:text-ink-faint focus:border-accent",
        "focus:shadow-focus resize-y border px-3 py-2 focus:outline-none",
        mono && "font-mono",
        className,
      )}
      {...props}
    />
  );
}
