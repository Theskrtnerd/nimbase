# Security

## Report a problem

Please do not open a public issue for a security problem.

Use **Security → Report a vulnerability** on this repository. Say what you found, how to reproduce it and what it allows. We aim to reply within a few days. Please give us time to ship a fix before you publish.

## Running your own

- Set `BETTER_AUTH_SECRET` to a long random value and serve the app over HTTPS.
- Behind a reverse proxy, set `TRUST_PROXY=true` so rate limits count each visitor, and do not expose the app's port directly.
- `NIMBASE_AUTH_DISABLED` is for a laptop. It signs everyone in as one sample user and never works in production mode.
- Anyone who can reach the app can create an account and a workspace.
- A skill's public link lets anyone who has it view and download the latest version.
