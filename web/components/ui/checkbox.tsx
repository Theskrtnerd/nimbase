import type { ComponentProps } from "react";
import { Check } from "lucide-react";
export function Checkbox(props: Omit<ComponentProps<"input">, "type">) {
  return (
    <span className="relative inline-flex size-4 shrink-0">
      <input
        {...props}
        type="checkbox"
        className="peer border-line checked:bg-ink disabled:bg-deep size-4 appearance-none rounded-sm border"
      />
      <Check
        aria-hidden
        className="text-paper pointer-events-none absolute inset-0 hidden size-4 peer-checked:block"
      />
    </span>
  );
}
