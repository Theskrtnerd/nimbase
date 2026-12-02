import type { ComponentProps } from "react";
export function Select(props: ComponentProps<"select">) {
  return (
    <select
      className="rounded-control bg-surface border-line h-8 w-full border px-2"
      {...props}
    />
  );
}
