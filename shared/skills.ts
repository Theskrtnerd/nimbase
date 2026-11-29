import { z } from "zod";
export const skillName = z
  .string()
  .max(64)
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "Use lowercase letters, digits and single hyphens.",
  );
export const description = z.string().min(1).max(1024);
export const file = z.object({ path: z.string(), content: z.string() });
export const createSkill = z.object({
  name: skillName,
  description,
  instructions: z.string(),
  files: z.array(file).optional(),
});
export const updateSkill = createSkill
  .pick({ description: true, instructions: true })
  .extend({ message: z.string().optional() });
export const listQuery = z.object({ created: z.literal("me").optional() });
export const summary = z.object({
  name: skillName,
  description,
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  authorName: z.string(),
  authorAgent: z.string().nullable(),
});
export const skillList = z.array(summary);
export const skillDetail = summary.extend({
  message: z.string(),
  files: z.array(file),
});
export const createWorkspace = z.object({ name: z.string().trim().min(1) });
export const workspace = createWorkspace.extend({
  id: z.string(),
  role: z.enum(["admin", "member"]),
});
export const session = z.object({
  user: z
    .object({ id: z.string(), name: z.string(), email: z.email() })
    .nullable(),
  workspace: workspace.nullable(),
  providers: z.array(z.enum(["github", "google"])),
});
export const errorResponse = z.object({ message: z.string() });
