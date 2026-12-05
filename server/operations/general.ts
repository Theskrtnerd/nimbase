import { operation } from "./define.js";
import { z } from "zod";
import { guides } from "../mcp/guide.js";
import { recordFeedback, feedbackMessage } from "../feedback.js";
export const get_guide = operation({
  name: "get_guide",
  effect: "read",
  title: "Read the guide",
  description:
    "Read how to use Nimbase. For setup and a first useful task, use onboarding. Call it with no topic before you change anything, then with the topic for the job.",
  input: z.object({
    topic: z
      .enum([
        "nimbase",
        "onboarding",
        "example-pr-description",
        "writing-skills",
        "building-a-stack",
        "sharing",
        "importing",
        "reviewing",
        "local-files",
      ])
      .optional()
      .describe(
        "nimbase: everyday workflow; onboarding: setup and first task; example-pr-description: try a sample without saving; building-a-stack: assemble a stack; writing-skills: manage skills; sharing: manage access; importing: import and update; reviewing: review usage; local-files: sync with the CLI.",
      ),
  }),

  run: (_, { topic = "nimbase" }) => guides[topic],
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
