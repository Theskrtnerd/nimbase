# Nimbase decisions

Where the product and the infrastructure stand.

## Product

- Nimbase is a registry for a team's agent skills.
- The skill is the unit. A stack is an ordered list of skills.
- Skills only. No commands, hooks or subagents.
- The cloud registry is the source of truth.
- It works with coding agents and AI chat apps: Claude Code, Claude, ChatGPT, Codex, Cursor and any other MCP client.
- A web app to browse, create, edit, share and see history.
- No desktop app.
- The server makes no model calls. All AI work runs on the user's own agent.
- Sign-in with GitHub and Google. One email is one account across both.

## People

- A workspace has two roles: Admin and Member.
- A person belongs to one workspace.
- People join through an invite that an admin sends by email. An invite works once and lasts seven days.
- An admin can resend an invite, copy its link or cancel it.
- Admins change roles, remove people and make teams.

## Connector

- One connector serves every agent: a remote MCP server with OAuth, at `/mcp` on the app's address.
- The web app has a connect step for each agent, and lists the agents a person has connected. A person can disconnect an agent.
- Tools: guide, find, use, save, history, restore, share and report an issue.
- The connector's opening instructions tell an agent to look for a skill before it starts a task, and name the skills the person can use.
- Every call carries the agent's name, so each change shows who made it.
- A small plugin per app adds the connector and one built-in skill.

## Sharing

- A new skill is private to the person who made it.
- Share a skill or a stack with a person, a team or the whole workspace.
- Two levels: can use and can edit.
- Admins can see and edit every skill and stack in their workspace.
- Sharing a stack shares its skills.
- No install step. Once a skill is shared with you, your connected agents can use it.
- A link lets anyone view and download a skill. It is off by default, needs no sign-in and never allows editing.
- Links cover people outside the workspace. There are no email guests for now.

## Versions

- Every save makes a numbered version. The newest is live.
- An agent's edit goes live at once. There is no approval step.
- Each version records its author: a person or their agent.
- Each version carries a one-line message, written by the agent on save.
- Undo and restore bring an earlier version back as a new version.

## Infrastructure

- One TypeScript repo, one package. Node 22 and pnpm.
- Server: Hono on Node.
- Database: Postgres through Drizzle. PGlite runs in its place when `DATABASE_URL` is unset.
- Skills are stored in Postgres by content hash. No object storage.
- Sign-in: Better Auth.
- Email: Resend. Without it, invites are still made and an admin copies each link.
- Web: React, Vite, Tailwind, Radix and Lucide. The design rules are in `DESIGN.md`.
- Checks: TypeScript, ESLint, Prettier and Vitest, run by `pnpm check`.
- Address: `skills.nimbase.ai`, with the API under `/api`.
- One hosted version, kept self-hostable.
- Hosting: Vercel for the app and Neon for Postgres. Production builds apply database changes.
- On a laptop, `NIMBASE_AUTH_DISABLED=true` signs in a sample user without OAuth keys. It works only on localhost and never in production.
- CI runs only when started by hand.

## Open source

- AGPL-3.0 for everything, the CLI included.
- Private until a first version works. The history is written to be published.
- A contributor agreement starts when the repo goes public.

## Order

Built: sign-in, skills with versions, the connector, the hosted app, people and teams, sharing, history and stacks.

Next:

1. A plugin per app.
2. Docker.
3. The CLI.

## Later

- Scan a skill on save.
- Usage tracking.
- A personal version of a shared skill.
- Belonging to more than one workspace.
- CLI sync of local skill files for coding agents. Updates are never silent, and a local edit is never overwritten.
