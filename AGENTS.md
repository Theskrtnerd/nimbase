# Agent rules

Rules for every agent working in this repo. Agent guidance lives only in this file; `CLAUDE.md` only imports it.

## Open source

- This repo is public, with its full history. Write every file and commit message for that audience.
- Never commit secrets, keys or `.env` files.
- Never name real companies, clients or people. Sample data is fictional only.

## Markdown

- Never create a markdown file unless the user asks for it. That includes plans, notes, summaries and READMEs.

## Comments

- Write no code comments, doc comments or TODOs.
- When a "why" seems to need a comment, first try to express it as a type, a test or a lint rule.
- If a comment is still needed, ask the user before adding it. If you cannot ask, leave it out and propose it in your final report.
- Tool directives such as `@ts-expect-error` and lint disables need the same approval.

## Changes

- Make the smallest change that solves the task. Add nothing speculative.
- Leave unrelated code alone.

## Verification

- Run the real check before saying a task is done.
- If you could not verify, say "done, unverified".

## Git

- Maintainers commit and push straight to `main`. Everyone else opens a pull request.
- Commit and push only after the user approves the change.
