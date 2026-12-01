import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
export type Auth = {
  address: string;
  clientId: string;
  accessToken: string;
  refreshToken: string;
  expiry: number;
  tokenEndpoint: string;
};
async function json(response: Response) {
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      data.error_description ?? data.message ?? "Sign-in failed.",
    );
  return data;
}
export async function exchange(
  send: typeof fetch,
  auth: Auth,
  params: Record<string, string>,
): Promise<Auth> {
  const data = await json(
    await send(auth.tokenEndpoint, {
      method: "POST",
      body: new URLSearchParams({
        client_id: auth.clientId,
        resource: auth.address + "/mcp",
        ...params,
      }),
    }),
  );
  if (typeof data.access_token !== "string")
    throw new Error("Missing access token.");
  return {
    ...auth,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? auth.refreshToken,
    expiry: Date.now() + data.expires_in * 1000,
  };
}
export async function login(
  address: string,
  send: typeof fetch,
  open: (url: string) => Promise<void>,
  write: (s: string) => void,
) {
  const metadata = await json(
    await send(address + "/.well-known/oauth-authorization-server/api/auth"),
  );
  for (const endpoint of [
    metadata.authorization_endpoint,
    metadata.registration_endpoint,
    metadata.token_endpoint,
  ]) {
    const url = URL.parse(endpoint);
    if (
      !url ||
      !["http:", "https:"].includes(url.protocol) ||
      url.origin !== new URL(address).origin
    )
      throw new Error("Invalid sign-in endpoint.");
  }
  const state = randomBytes(32).toString("base64url"),
    verifier = randomBytes(48).toString("base64url");
  let accept!: (code: string) => void;
  let reject!: (error: Error) => void;
  const callback = new Promise<string>((yes, no) => {
    accept = yes;
    reject = no;
  });
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/callback") {
      res.writeHead(404).end();
      return;
    }
    const code = url.searchParams.get("code");
    if (url.searchParams.get("state") !== state || !code) {
      res.writeHead(400).end("Sign-in failed.");
      reject(new Error("Invalid sign-in callback."));
      return;
    }
    res.end("Signed in. You can close this tab.");
    accept(code);
  });
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const socket = server.address();
    if (!socket || typeof socket === "string")
      throw new Error("Cannot start sign-in.");
    const redirect_uri = "http://127.0.0.1:" + socket.port + "/callback";
    const client = await json(
      await send(metadata.registration_endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Nimbase CLI",
          redirect_uris: [redirect_uri],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        }),
      }),
    );
    const url = new URL(metadata.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource: address + "/mcp",
      scope: "offline_access",
    }).toString();
    const timer = setTimeout(
      () => reject(new Error("Sign-in timed out after 5 minutes.")),
      300000,
    );
    try {
      write("Opening your browser to sign in. If it does not open, visit:");
      write(url.href);
      void open(url.href).catch(() => {});
      const code = await callback;
      return await exchange(
        send,
        {
          address,
          clientId: client.client_id,
          tokenEndpoint: metadata.token_endpoint,
          accessToken: "",
          refreshToken: "",
          expiry: 0,
        },
        {
          grant_type: "authorization_code",
          code,
          redirect_uri,
          code_verifier: verifier,
        },
      );
    } finally {
      clearTimeout(timer);
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
