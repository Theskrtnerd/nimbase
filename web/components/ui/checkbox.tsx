import type { ComponentProps } from "react";
import { Check } from "lucide-react";
export function Checkbox(props: Omit<ComponentProps<"input">, "type">) {
  return (
    <span className="relative inline-flex size-4 shrink-0">
      <input
        {...props}
        type="checkbox"
        className="peer rounded-tag bg-surface inset-ring-line checked:bg-ink disabled:bg-sub disabled:inset-ring-line-soft size-4 cursor-[inherit] appearance-none inset-ring checked:inset-ring-0 disabled:inset-ring"
      />
      <Check
        aria-hidden
        className="text-paper pointer-events-none absolute inset-0 hidden size-4 peer-checked:block"
      />
    </span>
  );
}
