# COSQUA agent harness (Cursor + Claude)

This repository ships a **harness**: rules, skills and hooks that steer AI agents (Cursor Agent, Claude Code, CI) towards the same conventions, without duplicating the technical documentation in [AGENTS.md](./AGENTS.md).

The harness is **self-contained**: every path is relative to this folder, which can be copied elsewhere as is.

## Goals

1. **A single reference** for agent workflows (skills, manifest, hooks).
2. **Cursor and Claude compatibility**: skills live in `agents/skills/`; Cursor loads them through `.cursor/skills` and Claude Code through `.claude/skills` (symlinks).
3. **Delegation to suitable models**: simple tasks do not consume the most capable model.
4. **Automatic maintenance**: after a "structural" file changes, the agent checks whether the harness must follow (hook + `harness-sync` skill).
5. **Read-only git**: the agent **never runs** a git or `gh` command that modifies the repository — **no `commit`, no `push`**, no `add`, rebase, merge, etc.

## Language

All harness files (docs, rules, skills, hooks, manifest) are written in **English**. French appears only when quoting application content (UI labels, seed data, message examples).

## Git: read-only (mandatory)

| Allowed (examples)                                                   | Forbidden                                                               |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `git status`, `git diff`, `git log`, `git show`, `git branch` (list) | `git commit`, `git push`, `git add`                                     |
| `git rev-parse`, `git merge-base`, `git blame`                       | `git reset`, `git rebase`, `git merge`, `git cherry-pick`, `git revert` |
| `gh pr view`, `gh run list`                                          | `gh pr create`, `gh repo create`, `gh release create`                   |

- **Cursor**: the `beforeShellExecution` hook (`.cursor/hooks/git-no-write.sh`) blocks these commands.
- **Claude Code**: `.claude/settings.json` denies them (`permissions.deny`) and the `PreToolUse` hook `.claude/hooks/git-guard.mjs` blocks them anywhere in the command line — do not work around it.
- **Humans**: the `pre-commit` git hook (husky + lint-staged, enabled by `pnpm install`) formats and lints staged files.

If the user wants to version changes: suggest the commit message and the commands for them to run **themselves**. See [agents/skills/no-git-writes/SKILL.md](agents/skills/no-git-writes/SKILL.md).

## Layout

```
cosqua/
├── HARNESS.md                    # This file — harness entry point
├── AGENTS.md                     # Technical doc for agents (stack, commands, conventions)
├── CLAUDE.md                     # Claude Code entry point (imports AGENTS.md)
├── .claude/
│   ├── CLAUDE.md                 # Claude Code reminders
│   ├── settings.json             # Permissions + hooks (git-guard, post-edit, verify)
│   ├── hooks/*.mjs               # Claude Code hook scripts (Node, no dependency)
│   └── skills → ../agents/skills # Symlink
├── .husky/pre-commit             # lint-staged (humans)
├── agents/
│   ├── harness-manifest.json     # Harness files + update triggers
│   └── skills/                   # Project skills (single source)
└── .cursor/
    ├── hooks.json                # Cursor hooks (session, post-edit, subagents, git)
    ├── hooks/                    # Hook scripts (bash + python3)
    ├── rules/*.mdc               # Persistent Cursor rules
    └── skills → ../agents/skills # Symlink
```

## Delegation: models and subagents

Keep the main model for architecture decisions, cross-cutting changes and ambiguous bugs. Delegate the rest to **lighter models** or **subagents** as soon as the task is bounded and low-risk.

| Kind of task                                                                          | Recommended delegation                | Claude Code |
| ------------------------------------------------------------------------------------- | ------------------------------------- | ----------- |
| One or two commands or edits (lint, format, Make)                                     | Direct shell, no drive-by refactoring | No subagent |
| File search, "where is X?", repetitive renames, provided FR/EN keys                   | `explore` subagent or fast model      | Haiku       |
| Targeted tests, isolated UI component, localized bug, documentation, CI investigation | Subagent, then `make check`           | Sonnet      |
| Prisma schema + migration, auth, permissions, import, AI, performance, architecture   | **Main model** + read `AGENTS.md`     | Main model  |

**Anti-patterns**: using the most powerful model to rename a variable or reformat; 50 file reads without an exploration subagent.

Detailed matching and escalation rules: [agents/skills/delegate-tasks/SKILL.md](agents/skills/delegate-tasks/SKILL.md).

## Project skills

| Skill                     | When to use it                                                       |
| ------------------------- | -------------------------------------------------------------------- |
| `cosqua-overview`         | Start of a task: product, quick start, skill index, golden rules     |
| `cosqua-nextjs`           | Pages, Server Actions, route handlers, org-scoped loading            |
| `cosqua-auth-permissions` | Auth.js (password, GitHub), current organization, role matrix        |
| `cosqua-data`             | Prisma schema, migrations, partial indexes, seed, KPIs               |
| `cosqua-ui`               | shadcn "base-nova" (Base UI), shared components, responsive          |
| `cosqua-i18n`             | next-intl, FR/EN keys, translated error codes                        |
| `cosqua-ai`               | AI providers per organization, AI SDK registry, encrypted keys, chat |
| `cosqua-import`           | CSV/XLSX library import, CSV export                                  |
| `cosqua-testing`          | `pnpm verify`, Vitest, Playwright, hooks, CI                         |
| `delegate-tasks`          | Before a large piece of work — choose a model / subagent             |
| `harness-sync`            | After a structural file changes (see the manifest)                   |
| `no-git-writes`           | Before any `git` / `gh` command — read-only                          |

The per-area skills are short and point to the real files: keep them up to date when the code changes (the
manifest maps each area of the code to its skill).

## Cursor hooks

Configured in [.cursor/hooks.json](.cursor/hooks.json):

| Event                                  | Role                                                       |
| -------------------------------------- | ---------------------------------------------------------- |
| `sessionStart`                         | Reminder: read `HARNESS.md` / `AGENTS.md`, delegation, git |
| `postToolUse` (`Write` / `StrReplace`) | Checks whether the edited file requires a harness update   |
| `subagentStart`                        | Delegation reminder depending on the subagent type         |
| `beforeShellExecution` (`git` / `gh`)  | Refuses commit, push, add and other git/gh writes          |

## Claude Code hooks

Configured in [.claude/settings.json](.claude/settings.json) (Node scripts in `.claude/hooks/`):

| Event                                    | Role                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `PreToolUse` (`Bash`)                    | `git-guard.mjs`: refuses git/gh writes, even inside `cd x && git …`                                    |
| `PostToolUse` (`Edit\|Write\|MultiEdit`) | `post-edit.mjs`: prettier + eslint --fix; ESLint errors sent back; harness-sync reminder               |
| `Stop`                                   | `verify.mjs`: `pnpm verify` must be green (skipped if the tree has not changed since the last success) |

The harness-sync reminder reads the same manifest as the Cursor hook `harness-sync-check.py`.

## When to update the harness

Whenever a change touches:

- `package.json`, `Makefile`, `docker-compose.yml`, `Dockerfile`, `.env.example`
- `prisma/schema.prisma` or the migrations
- `src/auth.ts`, `src/proxy.ts`, `src/lib/permissions.ts`, `src/lib/session.ts`
- the conventions described in `AGENTS.md`

Then update `agents/harness-manifest.json`, the relevant skill, `.cursor/rules/*.mdc` and the relevant sections of `AGENTS.md`. The `harness-sync-check` hook sends a reminder; the agent must **propose** the updates, not ignore them.

## Agent checklist (end of task)

- [ ] `make check` (= `pnpm verify`: typecheck + format + lint + unit tests, enforced by the `Stop` hook); `make e2e` if a UI flow changed
- [ ] New visible feature: a Playwright scenario; new pure logic: a Vitest test
- [ ] Translation keys added in FR **and** EN
- [ ] Every new Server Action goes through `requirePermission` + org-scoped loading
- [ ] Structural file changed: harness up to date (including the area's skill), or "not needed" justified
- [ ] Minimal diff, code and harness files in English
- [ ] No git/gh write command run by the agent

## Evolving the harness

New skill: `agents/skills/<name>/SKILL.md` (frontmatter `name` + a `description` that says **when** to use it), then add it to `cosqua-overview` and to the table above. New Cursor rule: `.cursor/rules/<name>.mdc`. Register new paths in `agents/harness-manifest.json`.
