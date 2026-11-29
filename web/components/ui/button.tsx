import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";
import { cva, type VariantProps } from "class-variance-authority";

const styles = cva(
  cn(
    "inline-flex h-8 items-center justify-center gap-1.5",
    "rounded-control text-body px-3 font-medium disabled:opacity-50",
    "[&_svg]:size-3.5",
  ),
  {
    variants: {
      variant: {
        default: "bg-surface text-ink shadow-ring hover:shadow-ring-hover",
        primary: "bg-ink text-paper",
        bare: "px-2 text-ink-soft hover:bg-sub",
        danger: "px-2 text-danger hover:bg-danger-wash",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  variant,
  icon,
  children,
  className,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof styles> & { icon?: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(styles({ variant }), className)}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
