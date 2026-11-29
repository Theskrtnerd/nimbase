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
  return betterAuth({
    plugins: devAuthEnabled(config) ? [devSignInPlugin(config)] : [],
    baseURL: config.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db.client, {
      provider: "pg",
      schema,
      transaction: true,
    }),
    socialProviders: providers,
  });
}
