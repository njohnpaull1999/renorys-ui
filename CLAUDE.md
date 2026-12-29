@AGENTS.md

# Branches (required)

- Develop on `dev/<name>` branches only. Never commit or push to `staging-release` or `main` directly.
- Merge `dev/<name>` into `staging-release` by pull request, and only when the feature or fix is
  ready to be tested in UAT.
- Release to production by pull request from `staging-release` into `main`, after UAT testing.

# Development log (required)

Every task in this repository is recorded in `docs/development-log.md`:

- **Decisions** — for each meaningful code change: what changed, why,
  alternatives rejected, follow-ups. Newest first.
- **Audit log** — for each prompt worked on: a dated entry listing every action
  taken (code edits, Azure / Microsoft 365 changes, permissions, deployments,
  commits, and anything that failed).

Update it as part of the work, before reporting back — not as an afterthought.
Never write secret values into it; name the setting or file that holds them.
