import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export function Tag({
  tone = "neutral",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: "neutral" | "accent" }) {
  return (
    <span
      className={cn(
        "rounded-tag border-line inline-flex h-4.5 items-center",
        "text-caption border px-1.5 font-medium",
        tone === "accent" ? "text-accent" : "text-ink-soft",
        className,
      )}
      {...props}
    />
  );
}
