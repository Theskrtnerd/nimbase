import { Tooltip as R } from "radix-ui";
import { Info } from "lucide-react";
import { IconButton } from "./icon-button";
export function Tooltip({ label, text }: { label: string; text: string }) {
  return (
    <R.Provider delayDuration={150}>
      <R.Root>
        <R.Trigger asChild>
          <IconButton
            aria-label={label}
            className="text-ink-faint size-5 [&_svg]:size-3.5"
          >
            <Info />
          </IconButton>
        </R.Trigger>
        <R.Portal>
          <R.Content
            side="right"
            sideOffset={4}
            className="bg-ink text-paper rounded-row text-caption z-20 max-w-70 px-3 py-2"
          >
            {text}
          </R.Content>
        </R.Portal>
      </R.Root>
    </R.Provider>
  );
}
