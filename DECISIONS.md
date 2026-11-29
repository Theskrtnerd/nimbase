# Nimbase decisions

Where the product and the infrastructure stand.

## Product

- Nimbase is a registry for a team's agent skills.
- The skill is the unit. A stack is a list of skills.
- Skills only. No commands, hooks or subagents.
- The cloud registry is the source of truth.
- It works with coding agents and AI chat apps: Claude Code, Claude, ChatGPT, Codex, Cursor and any other MCP client.
- A web app to browse, create, edit, share and see history.
- No desktop app.
- The server makes no model calls. All AI work runs on the user's own agent.
- Sign-in with GitHub and Google.
- A workspace has two roles: Admin and Member.

## Connector

- One connector serves every agent: a remote MCP server with OAuth, at `/mcp` on the app's address.
- The web app has a connect step for each agent.
- First tools: guide, find, use and save. History, restore and share follow.
- The connector's opening instructions tell an agent to look for a skill before it starts a task, and to read the guide before it saves one.
- Every call carries the agent's name, so each change shows who made it.
- A feedback tool lets agents report where the connector fails.
- A small plugin per app adds the connector and one built-in skill.

## Sharing

- Share a skill or a stack with a person, a team or the whole workspace.
- Two levels: can use and can edit.
- No install step. Once a skill is shared with you, your connected agents can use it.
- A link lets anyone view and use a skill. It is off by default, needs no sign-in and never allows editing.
- Links cover people outside the workspace. There are no email guests for now.

## Versions

- Every save makes a numbered version. The newest is live.
- An agent's edit goes live at once. There is no approval step.
- Each version records its author: a person or their agent.
- Each version carries a one-line message, written by the agent on save.
- Undo restores an earlier version.

## Infrastructure

- One TypeScript repo, one package. Node 22 and pnpm.
- Server: Hono on Node.
- Database: Postgres through Drizzle. PGlite runs in its place when `DATABASE_URL` is unset.
- Skills are stored in Postgres by content hash. No object storage.
- Sign-in: Better Auth.
- Web: React, Vite, Tailwind, Radix and Lucide. The design rules are in `DESIGN.md`.
- Checks: TypeScript, ESLint, Prettier and Vitest, run by `pnpm check`.
- Address: `skills.nimbase.ai`, with the API under `/api`.
- One hosted version, kept self-hostable.
- Hosting: Vercel for the app and Neon for Postgres.
- On a laptop, `NIMBASE_AUTH_DISABLED=true` signs in a sample user without OAuth keys. It works only on localhost and never in production.
- CI runs only when started by hand.

## Open source

- AGPL-3.0 for everything, the CLI included.
- Private until a first version works. The history is written to be published.
- A contributor agreement starts when the repo goes public.

## Order

1. Sign-in and a real skill with versions.
2. The connector, tested in Claude Code.
3. Online at `skills.nimbase.ai`, tested in Claude and ChatGPT.
4. Sharing, history and undo.
5. A plugin per app, a download button and Docker.

## Later

- Scan a skill on save for security issues/vulnerabilities.
- Usage tracking.
- A personal version of a shared skill.
- CLI sync of local skill files for coding agents. Updates are never silent, and a local edit is never overwritten.
