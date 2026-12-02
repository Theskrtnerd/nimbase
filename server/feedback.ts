import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  user,
  workspace,
  membership,
  agentFeedback,
  rateLimit,
} from "./db/schema.js";
import { type Db, type Access, SkillError } from "./skills.js";
import type { Sender } from "./email.js";
import { env } from "./env.js";
export const feedbackMessage = z.string().trim().min(1).max(4000);
export async function recordFeedback(
  db: Db,
  a: Access,
  agentName: string | null,
  message: string,
  sender: Sender | null,
) {
  const who = await db.transaction(async (tx) => {
    const [person] = await tx
      .select({ name: user.name, email: user.email, workspace: workspace.name })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .innerJoin(workspace, eq(workspace.id, membership.workspaceId))
      .where(and(eq(user.id, a.userId), eq(workspace.id, a.workspaceId)))
      .for("share");
    if (!person) throw new SkillError(403, "Join a workspace first.");
    const now = Date.now(),
      expired = sql`${rateLimit.lastRequest} <= ${now - 60000}`;
    const [limit] = await tx
      .insert(rateLimit)
      .values({ key: "feedback:" + a.userId, count: 1, lastRequest: now })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimit.count}+1 end`,
          lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
        },
      })
      .returning();
    if (limit.count > 5) throw new SkillError(429, "Try again in a minute.");
    await tx
      .insert(agentFeedback)
      .values({ ...a, whatHappened: message, agentName });
    return person;
  });
  if (sender && env.FEEDBACK_EMAIL)
    try {
      await sender({
        to: [env.FEEDBACK_EMAIL],
        subject: "Nimbase feedback",
        text: [
          who.name + " <" + who.email + ">",
          who.workspace,
          agentName ? "Agent: " + agentName : "Person",
          "",
          message,
        ].join("\n"),
      });
    } catch {
      console.error("Feedback email delivery failed.");
    }
}
