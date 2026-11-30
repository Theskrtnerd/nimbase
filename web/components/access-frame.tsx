import type { z } from "zod";
import type { session } from "../../shared/skills";
import type { ReactNode } from "react";

export function LegalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      className="underline"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}
export const setupSteps = ["Workspace", "Agent", "Skills", "Team"] as const;
export function AccessFrame({
  children,
  steps,
  current,
  legal,
  wide,
}: {
  children: ReactNode;
  steps?: readonly string[];
  current?: string;
  legal?: z.infer<typeof session>["legal"];
  wide?: boolean;
}) {
  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col px-6">
      <header className="flex min-h-16 flex-wrap items-center gap-2 font-semibold">
        <span className="flex items-center gap-2">
          <img alt="" src="/mark.svg" className="size-6" />
          Nimbase
        </span>
        {steps && (
          <ol
            aria-label="Setup steps"
            className="text-caption ml-auto flex gap-2 font-normal"
          >
            {steps.map((step, i) => (
              <li
                key={step}
                aria-current={current === step ? "step" : undefined}
                className={
                  current === step ? "text-ink font-semibold" : "text-ink-faint"
                }
              >
                {i > 0 && (
                  <span aria-hidden="true" className="text-ink-faint mr-2">
                    ·
                  </span>
                )}
                {step}
              </li>
            ))}
          </ol>
        )}
      </header>
      <main
        className={
          "grid flex-1 justify-items-center py-8 " +
          (wide ? "items-start sm:pt-16" : "items-center")
        }
      >
        <div
          className={
            "grid w-full grid-cols-[minmax(0,1fr)] gap-4 " +
            (wide ? "max-w-[632px]" : "max-w-[352px]")
          }
        >
          {children}
        </div>
      </main>
      {legal && (
        <footer className="text-caption text-ink-faint flex min-h-16 items-center gap-4">
          © 2026 Nimbase <LegalLink href={legal.privacy}>Privacy</LegalLink>
          <LegalLink href={legal.terms}>Terms</LegalLink>
        </footer>
      )}
    </div>
  );
}
