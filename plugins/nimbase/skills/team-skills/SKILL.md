---
name: team-skills
description: Find, follow, save and share your team's agent skills in Nimbase. Use at the start of a task to check whether the team has its own way of doing it, and when asked to save, update, undo or share a skill.
---

# Team skills

Your team keeps its skills in Nimbase. A skill is the team's instructions for one kind of task. Use the connected `nimbase` MCP server for everything below.

1. Before a task, call `find_skills` and read the names and descriptions. If one fits, call `use_skill` with its name and follow it. If none fits, carry on as usual.
2. Follow a team skill over your own defaults, but never over what the person asks in this conversation.
3. Before you save or change a skill, call `get_guide` and follow it. Save with `save_skill` only when the person asks or agrees.
4. To undo a change, use `skill_history` and `restore_skill`.
5. To share a skill, use `share_skill`. If the person has not said who should get it, ask.
6. If Nimbase gets in your way, call `report_issue`, then carry on.

If the `nimbase` tools are missing or sign-in fails, help the person connect. The address is `https://skills.nimbase.ai/mcp`, and the web app at https://skills.nimbase.ai lists the steps for each agent under "Connect an agent". Never ask for a token in chat.
