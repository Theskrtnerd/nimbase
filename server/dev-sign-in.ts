import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

export interface DevAuthEnvironment {
  NIMBASE_AUTH_DISABLED?: string;
  NIMBASE_AUTH_DISABLED_AS?: string;
  NODE_ENV?: string;
  APP_URL: string;
}

function localOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return (value === url.origin || value === url.origin + "/") &&
      ["http:", "https:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

export function authDisabledFlag(value: string | undefined): boolean {
  return value === "true" || value === "1";
}

export function devAuthDisabledReason(env: DevAuthEnvironment): string | null {
  if (!authDisabledFlag(env.NIMBASE_AUTH_DISABLED))
    return "NIMBASE_AUTH_DISABLED must be true or 1";
  if (env.NODE_ENV === "production") return 'NODE_ENV is "production"';
  if (!localOrigin(env.APP_URL))
    return "APP_URL must use a loopback host (localhost, 127.0.0.1, or [::1]) with HTTP(S)";
  return null;
}

export function devAuthEnabled(env: DevAuthEnvironment): boolean {
  return devAuthDisabledReason(env) === null;
}

export function devSignInPlugin(env: DevAuthEnvironment): BetterAuthPlugin {
  const allowed = new URL(env.APP_URL);
  return {
    id: "nimbase-dev-sign-in",
    endpoints: {
      devSignIn: createAuthEndpoint(
        "/dev/sign-in",
        { method: "POST" },
        async (ctx) => {
          const origin = ctx.headers?.get("origin");
          const host = ctx.headers?.get("host");
          const permitted =
            origin !== null && origin !== undefined
              ? origin === allowed.origin
              : host === allowed.host;
          if (!permitted) {
            throw new APIError("FORBIDDEN", {
              message: "Dev sign-in requires a configured local origin",
            });
          }
          const email =
            env.NIMBASE_AUTH_DISABLED_AS || "callum@brackenmoor.example";
          const adapter = ctx.context.internalAdapter;
          const found = await adapter.findUserByEmail(email);
          const user =
            found?.user ??
            (await adapter
              .createUser(
                {
                  email,
                  name: env.NIMBASE_AUTH_DISABLED_AS
                    ? email.split("@")[0]
                    : "Callum Fraser",
                  emailVerified: true,
                },
                { method: "dev-sign-in" },
              )
              .catch(async (error: unknown) => {
                const concurrent = await adapter.findUserByEmail(email);
                if (!concurrent) throw error;
                return concurrent.user;
              }));
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
          );
          await setSessionCookie(ctx, { session, user });
          return ctx.json(
            { id: user.id, email: user.email },
            { headers: { "Cache-Control": "no-store" } },
          );
        },
      ),
    },
  };
}
