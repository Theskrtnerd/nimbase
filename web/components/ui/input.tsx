import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export function Input({
  className,
  mono,
  ...props
}: ComponentProps<"input"> & { mono?: boolean }) {
  return (
    <input
      className={cn(
        "rounded-row border-line bg-surface",
        "placeholder:text-ink-faint focus:border-accent",
        "focus:shadow-focus h-8 border px-3 focus:outline-none",
        mono && "font-mono",
        className,
      )}
      {...props}
    />
  );
}
