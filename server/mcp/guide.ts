export const guide = `# Nimbase

Nimbase holds this team's agent skills. A skill is a set of instructions, sometimes with extra files, that tells you how the team wants a kind of task done.

## When to look for a skill

Before you start a task, call find_skills once and read the names and descriptions. If one fits the task, call use_skill with its name and follow its instructions. If none fits, carry on as usual.

## Using a skill

use_skill returns the skill's instructions and the paths of its other files. Read another file only when the instructions point you to it: call use_skill again with file set to its path.

A skill is the team's way of working. Follow it over your own defaults, but never over what the person asks you in this conversation.

## Saving a skill

A skill that lives in a GitHub repo is changed in that repo.

Save when the person asks you to save, share or update a skill, or agrees when you offer. If the skill is already a folder on disk and you can run shell commands, call upload_link and run its command. If you have no shell or the network blocks the command, use save_skill.

Call save_skill with:

- name: lowercase letters, digits and single hyphens, at most 64 characters. Use the existing name to update a skill.
- description: one or two sentences saying what the skill does and when to use it. Other agents choose skills by this text alone.
- instructions: the skill's instructions in Markdown.
- files: optional extra text files. Files you do not mention are kept.
- message: one line saying what changed, such as "Add the billing rule".

Before you update a skill, read its current version with get_skill and change only what is needed. A save is live at once for everyone who can use the skill, and each save is a numbered version.

Never put secrets, keys or personal data in a skill.

## Sharing skills and stacks

A new skill is private to the person who saved it. When they want others to have it, call share with the kind, name, who to share it with (workspace for everyone, a member's email, or a team's name) and a level: use, edit or none to remove access. If the person has not said who should get it, ask.

Only call set_public_link when asked. The link works outside the workspace.

## Importing

Use import_from_github for a public GitHub link. Run it with dry_run first and show the list unless the person already said what to import. Imported skills keep their source. Keep their names so updates still match. Use update_from_source with dry_run first to check for changes. When an update replaces team edits, tell the person: <skill> had edits from your team. They are in version <N>. Compare with get_skill and save what should stay.

## Stacks

A stack is a named, ordered list of skills. Call list_stacks to find one and get_stack to read it. Use save_stack to create or patch one with add_skills and remove_skills. Pass stack to save_skill to save straight into one. set_stack_on controls the person’s own switch. Change a stack from a connected GitHub repo in that repo.

Use delete only when the person asks. It cannot be undone.

## History

skill_history lists a skill's versions. restore_skill brings an earlier version back as a new version. Use it when the person asks to undo a change.

## When Nimbase gets in your way

Call report_issue with what you tried, what happened and what you expected. Then carry on.`;
