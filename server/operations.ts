import { sharingOperations } from "./operations/sharing.js";
import { stackOperations } from "./operations/stacks.js";
import { get_guide, report_issue } from "./operations/general.js";
import { skillOperations } from "./operations/skills.js";

export const operations = [
  get_guide,
  ...skillOperations,
  ...stackOperations,
  ...sharingOperations,
  report_issue,
];
