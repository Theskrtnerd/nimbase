import type { z } from "zod";
import type { Database } from "../db/client.js";
import type { Access } from "../skills.js";
import type { Sender } from "../email.js";
export type Context = {
  db: Database["client"];
  access: Access;
  agent: string;
  origin: string;
  fetcher?: typeof fetch;
  secret: string;
  sender: Sender | null;
};
export type Operation<S extends z.ZodObject> = {
  name: string;
  admin?: true;
  title: string;
  description: string;
  input: S;
  effect: "read" | "write" | "replace";
  run(context: Context, input: z.output<S>): string | Promise<string>;
};
export function operation<S extends z.ZodObject>(
  entry: Operation<S>,
): Operation<z.ZodObject> {
  return entry;
}
