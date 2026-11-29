import { z } from "zod";
export const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.url().or(z.literal("")).optional(),
  })
  .parse(process.env);
