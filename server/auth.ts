import { mcp, type McpOptions } from "@better-auth/mcp";
import { getOAuthProviderApi } from "@better-auth/oauth-provider";
import { createAuthEndpoint } from "better-auth/api";
import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "./db/client.js";
import * as schema from "./db/schema.js";
import { env } from "./env.js";
import {
  authDisabledFlag,
  devAuthDisabledReason,
  devAuthEnabled,
  devSignInPlugin,
} from "./dev-sign-in.js";
const reason = devAuthDisabledReason(env);
if (authDisabledFlag(env.NIMBASE_AUTH_DISABLED) && reason)
  console.error("Dev sign-in disabled: " + reason);
const providers = {
  ...(env.AUTH_GITHUB_CLIENT_ID &&
    env.AUTH_GITHUB_CLIENT_SECRET && {
      github: {
        clientId: env.AUTH_GITHUB_CLIENT_ID,
        clientSecret: env.AUTH_GITHUB_CLIENT_SECRET,
      },
    }),
  ...(env.AUTH_GOOGLE_CLIENT_ID &&
    env.AUTH_GOOGLE_CLIENT_SECRET && {
      google: {
        clientId: env.AUTH_GOOGLE_CLIENT_ID,
        clientSecret: env.AUTH_GOOGLE_CLIENT_SECRET,
      },
    }),
};
export const configuredProviders = Object.keys(providers);
export function createAuth(db: Database, config = env) {
  const resource = new URL("/mcp", config.APP_URL).href;
  const options: McpOptions = {
    resource,
    resources: [resource],
    loginPage: "/login",
    consentPage: "/consent",
    disableJwtPlugin: true,
    scopes: ["openid", "offline_access"],
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    allowInsecureRedirectUri: (url) =>
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    clientRegistrationRequirePKCE: true,
    clientRegistrationDefaultScopes: ["offline_access"],
    clientRegistrationDefaultResources: [resource],
    clientRegistrationAllowedResources: [resource],
    grantTypes: ["authorization_code", "refresh_token"],
    refreshTokenReuseInterval: 0,
    storeTokens: {
      hash: async (token) => createHash("sha256").update(token).digest("hex"),
    },
    postLogin: {
      page: "/consent",
      shouldRedirect: () => false,
      consentReferenceId: () => undefined,
    },
  };
  return betterAuth({
    plugins: [
      ...(devAuthEnabled(config) ? [devSignInPlugin(config)] : []),
      mcp(options),
      {
        id: "connector-token",
        endpoints: {
          connectorIdentity: createAuthEndpoint(
            "/connector-identity",
            { method: "GET", metadata: { SERVER_ONLY: true } },
            async (ctx) => {
              const bearer = ctx.headers
                ?.get("authorization")
                ?.match(/^Bearer (.+)$/i);
              if (!bearer) return null;
              const token = await Promise.resolve(
                getOAuthProviderApi(ctx, options).validateAccessToken(
                  bearer[1],
                ),
              ).catch((error: unknown) => {
                if (
                  error &&
                  typeof error === "object" &&
                  "statusCode" in error &&
                  error.statusCode === 401
                )
                  return null;
                throw error;
              });
              if (
                !token?.active ||
                token.cnf ||
                !token.sub ||
                typeof token.client_id !== "string" ||
                ![token.aud].flat().includes(resource)
              )
                return null;
              return { userId: token.sub, clientId: token.client_id };
            },
          ),
        },
      },
    ],
    baseURL: config.APP_URL,
    secret: config.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db.client, {
      provider: "pg",
      schema,
      transaction: true,
    }),
    account: {
      accountLinking: { enabled: true },
    },
    socialProviders: providers,
  });
}
