import type { ReactNode } from "react";

export function LegalLink({
  privacy,
  children,
}: {
  privacy?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      className="underline"
      href={privacy ? "https://nimbase.ai/privacy" : "https://nimbase.ai/terms"}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}
export function AccessFrame({ children }: { children: ReactNode }) {
  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col px-6">
      <header className="flex h-16 items-center gap-2 font-semibold">
        <img alt="" src="/mark.svg" className="size-6" />
        Nimbase
      </header>
      <main className="grid flex-1 place-items-center py-8">
        <div className="grid w-full max-w-[352px] gap-4">{children}</div>
      </main>
      <footer className="text-caption text-ink-faint flex min-h-16 items-center gap-4">
        © 2026 Nimbase <LegalLink privacy>Privacy</LegalLink>
        <LegalLink>Terms</LegalLink>
      </footer>
    </div>
  );
}
