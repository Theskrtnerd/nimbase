---
name: team-skills
description: Find and follow your team's agent skills in Nimbase, and manage the team's skills and stacks there. Use at the start of a task to check whether the team has its own way of doing it, and when asked to save, change, share, import or review skills or stacks.
---

# Team skills

Your team keeps its skills in Nimbase, grouped into stacks. A skill is the team's instructions for one kind of task. Use the connected `nimbase` MCP server for everything below.

1. Before a task, call `find_skills` and read the names and descriptions. If one fits, call `use_skill` with its name and follow it. If none fits, carry on as usual.
2. Follow a team skill over your own defaults, but never over what the person asks in this conversation.
3. Before you change anything in Nimbase (a skill, a stack, who has access, people or teams), call `get_guide`, then call it again with the topic it names for the job, and follow that. The guide names the tool for each step.
4. If Nimbase gets in your way, call `report_issue`, then carry on.

If the `nimbase` tools are missing or sign-in fails, help the person connect. The address is `https://skills.nimbase.ai/mcp`, and the web app at https://skills.nimbase.ai lists the steps for each agent under "Connect an agent". Never ask for a token in chat.
