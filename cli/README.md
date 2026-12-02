# nimbase

Keep your team's agent skills in step on your laptop.

[Nimbase](https://skills.nimbase.ai) is a registry for a team's agent skills. Agents that connect over MCP need nothing installed. This CLI is for coding agents that read skills as files: Claude Code, Codex and Cursor.

## Install

Needs Node 22.

```bash
npm install -g nimbase
```

## Use

```bash
nimbase login
nimbase sync
```

`login` opens your browser to sign in. `sync` shows what will change, waits for Enter, then writes your team's skills to `~/.agents/skills` and links them into `~/.claude/skills`. It never overwrites a local edit.

| Command                               | What it does                                      |
| ------------------------------------- | ------------------------------------------------- |
| `nimbase login [--url <address>]`     | Sign in. Use `--url` for a server you run.        |
| `nimbase logout`                      | Sign out on this laptop.                          |
| `nimbase status`                      | Show what differs between the laptop and the team |
| `nimbase sync [--yes]`                | Bring the laptop in step. `--yes` skips the wait. |
| `nimbase publish <name> [-m <text>]`  | Send a local skill up as a new version.           |

`publish` stops if the team's copy changed since your last sync. Add `--force` to send it anyway.

## Connector commands

Every connector tool is also a command. Run `nimbase commands` to list them. Use `@file` to read a value from disk.

```bash
nimbase find-skills --query release
nimbase save-skill --name release-notes --description "Write release notes" --instructions @notes.md --message "Add guide"
```

## Licence

[AGPL-3.0](https://github.com/nimbase-hq/nimbase/blob/main/LICENSE). Source at [github.com/nimbase-hq/nimbase](https://github.com/nimbase-hq/nimbase).
