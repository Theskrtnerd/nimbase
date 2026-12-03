import { useContext, type ReactNode } from "react";
import { Plug } from "lucide-react";
import { ConnectAgent } from "./connect-dialog";
import { Button } from "./ui/button";
export function PageHeader({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}) {
  const connect = useContext(ConnectAgent);
  return (
    <header className="border-line-soft flex min-h-12 flex-wrap items-center gap-2 border-b px-6">
      {typeof children === "string" ? (
        <h1 className="text-lead font-medium">{children}</h1>
      ) : (
        children
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2 py-2">
        {actions}
        {connect && (
          <Button onClick={connect}>
            <Plug />
            Connect AI
          </Button>
        )}
      </div>
    </header>
  );
}
