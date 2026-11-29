import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export function IconButton({
  className,
  ...props
}: ComponentProps<"button"> & { "aria-label": string }) {
  return (
    <button
      type="button"
      className={cn(
        "rounded-row text-ink-soft hover:bg-sub grid size-7",
        "place-items-center disabled:opacity-50 [&_svg]:size-4",
        className,
      )}
      {...props}
    />
  );
}
