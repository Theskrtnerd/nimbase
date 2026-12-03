import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { Dialog as R } from "radix-ui";
import { ArrowLeft, X } from "lucide-react";
import { IconButton } from "./icon-button";

export const Dialog = R.Root;
export const DialogTrigger = R.Trigger;
export function DialogContent({
  title,
  children,
  size,
  showClose = true,
  onBack,
  className,
  ...props
}: ComponentProps<typeof R.Content> & {
  title: string;
  size?: "wide";
  showClose?: boolean;
  onBack?: () => void;
}) {
  return (
    <R.Portal>
      <R.Overlay className="bg-backdrop fixed inset-0 z-10" />
      <R.Content
        aria-describedby={undefined}
        className={cn(
          "w-dialog rounded-dialog bg-surface shadow-modal fixed",
          "top-1/2 left-1/2 z-10 flex max-w-full -translate-1/2",
          "flex-col gap-4 px-6 pt-5 pb-6 focus:outline-none",
          size === "wide" && "w-dialog-wide",
          className,
        )}
        onOpenAutoFocus={(event) => {
          if (!(event.currentTarget instanceof HTMLElement)) return;
          event.preventDefault();
          (
            event.currentTarget.querySelector<HTMLElement>("input, textarea") ??
            event.currentTarget
          ).focus();
        }}
        {...props}
      >
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {onBack && (
              <IconButton aria-label="Back" onClick={onBack}>
                <ArrowLeft />
              </IconButton>
            )}
            <R.Title
              tabIndex={-1}
              className="text-lead font-medium focus:outline-none"
            >
              {title}
            </R.Title>
          </div>
          {showClose && (
            <R.Close asChild>
              <IconButton aria-label="Close">
                <X />
              </IconButton>
            </R.Close>
          )}
        </header>
        {children}
      </R.Content>
    </R.Portal>
  );
}
export function DialogFooter({
  className,
  ...props
}: ComponentProps<"footer">) {
  return (
    <footer
      className={cn("flex items-center justify-between", className)}
      {...props}
    />
  );
}
