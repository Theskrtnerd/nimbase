import { z } from "zod";
export const healthSchema = z.object({
  ok: z.literal(true),
  database: z.enum(["pglite", "postgres"]),
});
export type Health = z.infer<typeof healthSchema>;
