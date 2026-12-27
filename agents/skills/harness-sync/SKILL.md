---
name: harness-sync
description: Determines whether COSQUA agent harness files must be updated after code changes. Use when editing package.json, Makefile, docker files, the Prisma schema, auth/permissions, or when the harness-sync hook fires.
---

# Harness synchronization

## When to apply this skill

- The `harness-sync-check` hook (Cursor) or `post-edit.mjs` (Claude Code) added a reminder to the context.
- You just edited a file that matches a `pattern` in [agents/harness-manifest.json](../../harness-manifest.json).
- You are adding a Make command, an environment variable, a major dependency or a CI workflow.

## Procedure

1. Read `agents/harness-manifest.json` and find the `trigger`(s) whose `pattern` matches the file (path relative to the project root).
2. For each `suggest_updates` entry: open the file, check commands, paths and conventions; fix what is outdated.
3. New kind of structural file: add a `trigger` to the manifest.
4. New recurring agent workflow: consider a skill in `agents/skills/<name>/`.
5. Do not copy `AGENTS.md` into `HARNESS.md`: link to it.
6. Write every harness file in **English** (French only when quoting application content).

## Harness files

`HARNESS.md`, `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `.claude/settings.json`, `.claude/hooks/*.mjs`, `agents/harness-manifest.json`, `agents/skills/**/SKILL.md` (including the per-area `cosqua-*` skills), `.cursor/hooks.json`, `.cursor/hooks/*`, `.cursor/rules/*.mdc`, `.husky/pre-commit`.

An area skill that mentions a path, function or command that no longer exists is a bug: fix it in the same session.

## Expected output

Update needed: make the edits in the same session as the code change, or clearly report what remains to be done. Otherwise: one sentence of justification (e.g. "internal rename, no command changed").
