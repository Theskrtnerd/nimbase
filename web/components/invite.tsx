import { useState } from "react";
import { inviteResult } from "../../shared/skills";
import { request } from "../lib/api";
import { useAction } from "../lib/action";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter } from "./ui/dialog";
import { Textarea } from "./ui/textarea";
export function deliveryError(unsent: string[]) {
  return (
    "Couldn't email " + unsent.join(", ") + ". Copy their link from the list."
  );
}
export function Invite({
  close,
  refresh,
}: {
  close: () => void;
  refresh: () => void;
}) {
  const [emails, setEmails] = useState("");
  const action = useAction();
  function send() {
    return action.run(async () => {
      const { unsent } = await request("invites", inviteResult, "POST", {
        emails: emails.split(/[,\s]+/).filter(Boolean),
      });
      refresh();
      if (unsent.length) throw new Error(deliveryError(unsent));
      close();
    });
  }
  return (
    <Dialog open onOpenChange={close}>
      <DialogContent title="Invite people">
        <label className="flex flex-col gap-2">
          Emails
          <Textarea
            placeholder="name@company.com, name@company.com"
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
          />
        </label>
        {action.error && (
          <p role="alert" className="text-danger">
            {action.error}
          </p>
        )}
        <DialogFooter>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            disabled={action.busy || !emails.trim()}
            onClick={send}
          >
            {action.busy ? "Sending…" : "Send invites"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
