import { z } from "zod";
const secret = z.string().min(32);
export const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.url().or(z.literal("")).optional(),
    APP_URL: z.url().default("http://localhost:5173"),
    BETTER_AUTH_SECRET:
      process.env.NODE_ENV === "production"
        ? secret
        : z.preprocess(
            (value) => value || undefined,
            secret.default("nimbase-local-development-secret-only"),
          ),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
  })
  .parse(process.env);
