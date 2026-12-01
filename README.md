# Nimbase

A registry for your team's agent skills.

Save a skill once and share it with your team. Every teammate's agent can then find and use it: Claude Code, Claude, ChatGPT, Codex, Cursor or any other MCP client. Each change is a numbered version with an author, so you can see what changed and go back.

Hosted at [skills.nimbase.ai](https://skills.nimbase.ai).

## Get started

1. Sign in at [skills.nimbase.ai](https://skills.nimbase.ai) and name your workspace.
2. Connect an agent. The app has a step for each one. Any MCP client can use `https://skills.nimbase.ai/mcp`.
3. Ask your agent to save a skill and share it with your team.
4. Invite your team.

Claude Code, Codex and Cursor can also install the [plugin](plugins/nimbase).

## Run your own

Needs Docker.

```
git clone https://github.com/Theskrtnerd/nimbase
cd nimbase
echo "BETTER_AUTH_SECRET=$(openssl rand -hex 32)" > .env
docker compose up
```

Open http://localhost:4000. Until email is set up, sign-in links are printed in the app's log. [`.env.example`](.env.example) lists every setting.

## Develop

Needs Node 22.

```
corepack pnpm install
NIMBASE_AUTH_DISABLED=true corepack pnpm dev
```

Open http://localhost:5173. You are signed in as a sample user.

`corepack pnpm check` runs formatting, lint, types, tests and the builds.

[DECISIONS.md](DECISIONS.md) says what the product does. [DESIGN.md](DESIGN.md) holds the design rules.

## Contributing

Pull requests are welcome. Run `corepack pnpm check` first. Before we merge your first one, we ask you to sign a contributor agreement.

Found a security problem? Report it privately through the repo's Security tab, not in a public issue.

## Licence

[AGPL-3.0](LICENSE).
