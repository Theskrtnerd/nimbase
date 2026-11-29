import { invite } from "../../shared/skills";
import { useResource, request } from "../lib/api";
import { useAction } from "../lib/action";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter } from "./ui/dialog";
import { CommandBlock } from "./ui/command-block";
export function Invite({ close }: { close: () => void }) {
  const { data, setData, error } = useResource("invite", invite);
  const action = useAction();
  function change(method: string) {
    return action.run(async () =>
      setData(await request("invite", invite, method)),
    );
  }
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent title="Invite people">
        {data &&
          (data.token ? (
            <>
              <CommandBlock
                prompt={false}
                command={location.origin + "/join/" + data.token}
              />
              <div>
                <Button
                  disabled={action.busy}
                  variant="bare"
                  onClick={() => change("POST")}
                >
                  Replace link
                </Button>
                <Button
                  disabled={action.busy}
                  variant="danger"
                  onClick={() => change("DELETE")}
                >
                  Turn off link
                </Button>
              </div>
            </>
          ) : (
            <Button disabled={action.busy} onClick={() => change("POST")}>
              Create invite link
            </Button>
          ))}
        {(error || action.error) && (
          <p className="text-danger" role="alert">
            {error || action.error}
          </p>
        )}
        <DialogFooter className="justify-end">
          <Button onClick={close}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
