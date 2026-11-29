import { z } from "zod";
export const skillName = z
  .string("Add a name.")
  .min(1, "Add a name.")
  .max(64, "Keep the name within 64 characters.")
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "Use lowercase letters, digits and single hyphens in the name.",
  );
export const description = z
  .string("Add a description.")
  .min(1, "Add a description.")
  .max(1024, "Keep the description within 1024 characters.");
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
  instructions: z.string(),
  message: z.string(),
  files: z.array(file),
});
export const createWorkspace = z.object({
  name: z.string("Add a name.").trim().min(1, "Add a name."),
});
export const workspace = createWorkspace.extend({
  id: z.string(),
  role: z.enum(["admin", "member"]),
});
export const people = z.array(
  z.object({ name: z.string(), email: z.email(), role: workspace.shape.role }),
);
export const session = z.object({
  user: z
    .object({ id: z.string(), name: z.string(), email: z.email() })
    .nullable(),
  workspace: workspace.nullable(),
  devSignIn: z.boolean(),
  providers: z.array(z.enum(["github", "google"])),
});
export const errorResponse = z.object({ message: z.string() });

export const agentSave = createSkill.extend({
  delete_files: z.array(z.string()).optional(),
  message: z
    .string()
    .trim()
    .min(1)
    .regex(/^[^\r\n\u2028\u2029\0]+$/u, "Use a one-line version message."),
});
export const agents = z.array(
  z.object({ name: z.string(), lastUsedAt: z.iso.datetime() }),
);
export const consentDetails = z.object({ name: z.string(), host: z.string() });
