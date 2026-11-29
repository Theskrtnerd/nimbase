export const skills = [
  {
    changed: "You · 1h ago",
    description: "Write release notes in our voice, grouped by area.",
    name: "release-notes",
    shared: "3 people",
    version: "v5",
  },
  {
    changed: "Hannah's agent · 2h ago",
    description: "Review a pull request the way our team does.",
    name: "code-review",
    shared: "Workspace",
    version: "v13",
  },
  {
    changed: "Ravi Subramanian · 5h ago",
    description: "Turn an incident channel into a timeline and follow-ups.",
    name: "incident-notes",
    shared: "Platform team",
    version: "v9",
  },
  {
    changed: "You · Yesterday",
    description:
      "Write the pull request description from the diff and the ticket.",
    name: "pr-description",
    shared: "Workspace",
    version: "v6",
  },
  {
    changed: "Thuy Pham · Monday",
    description: "Cut, tag and announce a release in the right order.",
    name: "release-checklist",
    shared: "Platform team",
    version: "v4",
  },
  {
    changed: "Hannah Lindqvist · Last week",
    description: "Answer a new joiner's first-week questions from our docs.",
    name: "onboarding-guide",
    shared: "Workspace",
    version: "v11",
  },
  {
    changed: "Ravi's agent · 2 weeks ago",
    description: "Name tables, write joins and format queries our way.",
    name: "sql-style",
    shared: "Data team",
    version: "v3",
  },
  {
    changed: "You · 3 weeks ago",
    description: "Shape error responses the way our public API does.",
    name: "api-errors",
    shared: "Only you",
    version: "v2",
  },
] as const;
export const people = [
  {
    email: "hannah@brackenmoor.example",
    name: "Hannah Lindqvist",
    role: "Admin",
    teams: "Platform team",
  },
  {
    email: "callum@brackenmoor.example",
    name: "Callum Fraser (you)",
    role: "Admin",
    teams: "Platform team",
  },
  {
    email: "ravi@brackenmoor.example",
    name: "Ravi Subramanian",
    role: "Member",
    teams: "Data team, Platform team",
  },
  {
    email: "thuy@brackenmoor.example",
    name: "Thuy Pham",
    role: "Member",
    teams: "Platform team",
  },
  {
    email: "elena@brackenmoor.example",
    name: "Elena Markovic",
    role: "Member",
    teams: "Design",
  },
  {
    email: "jonas@brackenmoor.example",
    name: "Jonas Albrecht",
    role: "Member",
    teams: "Data team",
  },
  {
    email: "declan@brackenmoor.example",
    name: "Declan O'Rourke",
    role: "Member",
    teams: "",
  },
] as const;
export const versions = [
  {
    meta: "Hannah's agent · 2h ago",
    title: "v13 · Error handling before style",
  },
  { meta: "You · Yesterday", title: "v12 · Add the billing rule" },
  { meta: "Ravi's agent · Monday", title: "v11 · Shorter steps" },
  { meta: "Hannah Lindqvist · Last week", title: "v10 · One summary comment" },
  { meta: "Thuy Pham · 2 weeks ago", title: "v9 · Run the tests first" },
  { meta: "You · 3 weeks ago", title: "v8 · Link the checklist" },
] as const;
export const access = [
  ["Everyone at Brackenmoor", "Can use"],
  ["Platform team", "Can edit"],
  ["Hannah Lindqvist", "Can edit"],
  ["Anyone with the link", "Can use"],
] as const;
