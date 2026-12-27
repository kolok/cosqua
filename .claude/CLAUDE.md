# Claude Code — COSQUA

This repository uses the same agent harness as Cursor.

**Read first**: [../HARNESS.md](../HARNESS.md), then [../AGENTS.md](../AGENTS.md).

- **Project skills**: `.claude/skills` → `agents/skills/` (single source, shared with Cursor). Start with
  `cosqua-overview`, then load the skill of the area you touch (`cosqua-nextjs`, `cosqua-auth-permissions`,
  `cosqua-data`, `cosqua-ui`, `cosqua-i18n`, `cosqua-ai`, `cosqua-import`, `cosqua-testing`).
- **Hooks** (`settings.json`, scripts in `hooks/`):
  - `PreToolUse` Bash → `git-guard.mjs` refuses any git/gh write, even inside a compound command;
  - `PostToolUse` Edit/Write → `post-edit.mjs`: prettier + eslint --fix on the file (remaining ESLint errors
    come back to the agent) and a `harness-sync` reminder if the file is structural;
  - `Stop` → `verify.mjs`: `pnpm verify` must pass before handing back (skipped if nothing changed since the
    last green run).
- **Delegation** (`Agent` tool, `model` always explicit, without waiting to be asked): mechanical → `haiku`;
  bounded with some judgment → `sonnet`; architecture, security, data, ambiguity → main model; one or two
  steps → directly. Matching by kind of task: skill `delegate-tasks`.
- **Git**: **never** `commit`, `push`, `add` or any other git/gh write — skill `no-git-writes`.
- **Language**: harness files are written in English.
