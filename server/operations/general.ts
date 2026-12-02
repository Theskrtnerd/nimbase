import { operation } from "./define.js";
import { z } from "zod";
import { guide } from "../mcp/guide.js";
import { recordFeedback, feedbackMessage } from "../feedback.js";
export const get_guide = operation({
  name: "get_guide",
  effect: "read",
  title: "Read the guide",
  description:
    "Read how to use Nimbase, this team's registry of agent skills. Call it once before any other Nimbase tool.",
  input: z.object({}),

  run: () => guide,
});
export const report_issue = operation({
  name: "report_issue",
  effect: "write",
  title: "Report an issue",
  description:
    "Tell the Nimbase team when a tool failed, confused you or lacked something you needed. Then carry on with the task.",
  input: z.object({
    what_happened: feedbackMessage.describe(
      "What you tried, what happened and what you expected.",
    ),
  }),
  run: async ({ access: a, db, agent, sender }, { what_happened }) => {
    await recordFeedback(db, a, agent, what_happened, sender);
    return "Thanks for reporting the issue.";
  },
});
