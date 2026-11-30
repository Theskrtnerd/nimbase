import { useContext, useEffect, useState } from "react";
import { z } from "zod";
import { Account } from "../session";
import { request, useResource } from "../lib/api";
import { consentDetails } from "../../shared/skills";
import { AccessFrame } from "../components/access-frame";
import { Button } from "../components/ui/button";
export function ResumeAuthorization() {
  useEffect(() => {
    location.replace("/api/auth/oauth2/authorize" + location.search);
  }, []);
  return null;
}
export function Consent() {
  const session = useContext(Account)?.session;
  const { data, error } = useResource(
    "consent" + location.search,
    consentDetails,
  );
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  async function decide(accept: boolean) {
    setBusy(true);
    try {
      const { url } = await request(
        "auth/oauth2/consent",
        z.object({ url: z.url() }),
        "POST",
        { accept, oauth_query: location.search.slice(1) },
      );
      location.assign(url);
    } catch (e) {
      setFailure((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <AccessFrame legal={session?.legal}>
      {data && (
        <>
          <h1 className="text-title font-semibold">Connect {data.name}</h1>
          <p>
            {data.name} will be able to read and change your skills in{" "}
            {session?.workspace?.name}.
          </p>
          <p className="text-caption text-ink-faint">Returns to {data.host}</p>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void decide(true)}
          >
            Allow
          </Button>
          <Button disabled={busy} onClick={() => void decide(false)}>
            Cancel
          </Button>
        </>
      )}
      {(error || failure) && <p role="alert">{error || failure}</p>}
    </AccessFrame>
  );
}
