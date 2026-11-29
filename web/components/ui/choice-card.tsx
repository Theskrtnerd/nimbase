import type { ComponentProps, ReactNode } from "react";
import { RadioGroup } from "radix-ui";
import { cn } from "../../lib/cn";

export function ChoiceCard({
  options,
  className,
  ...props
}: ComponentProps<typeof RadioGroup.Root> & {
  options: { title: string; description?: string; icon?: ReactNode }[];
}) {
  return (
    <RadioGroup.Root className={cn("grid gap-3", className)} {...props}>
      {options.map(({ title, description, icon }) => (
        <RadioGroup.Item
          key={title}
          value={title}
          className={cn(
            "group rounded-card flex h-16 items-center gap-3 border border-transparent",
            "bg-surface shadow-ring data-[state=checked]:border-accent px-4 text-left",
            "[&_svg]:size-5",
          )}
        >
          {icon}
          <span className="flex-1">
            <span className="block font-medium">{title}</span>
            {description && (
              <span className="text-label text-ink-faint">{description}</span>
            )}
          </span>
          <span
            className={cn(
              "border-line grid size-4 place-items-center rounded-full border",
              "group-data-[state=checked]:bg-accent group-data-[state=checked]:border-accent",
            )}
          >
            <RadioGroup.Indicator className="bg-surface size-1.5 rounded-full" />
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
