import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { useEffect, useRef, useState } from "react";
import { Button } from "./button";

export function CommandBlock({
  command,
  prompt = true,
  className,
  ...props
}: ComponentProps<"div"> & { command: string; prompt?: boolean }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    await navigator.clipboard.writeText(command);
    clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), 1500);
  }
  return (
    <div
      className={cn(
        "rounded-track bg-code text-label text-code-ink shadow-code",
        "flex h-9 items-center gap-2 pr-2 pl-3 font-mono",
        className,
      )}
      {...props}
    >
      {prompt && <span className="text-prompt">$</span>}
      <code className="flex-1 truncate">{command}</code>
      <Button
        variant="bare"
        className="bg-copy-fill text-caption text-code-ink hover:bg-copy-fill h-5.5 font-sans"
        aria-live="polite"
        onClick={copy}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
