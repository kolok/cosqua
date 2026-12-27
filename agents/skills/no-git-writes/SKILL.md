---
name: no-git-writes
description: Forbids agent git and gh write commands on COSQUA (no commit, push, add, rebase). Use before running shell with git or gh, or when preparing to version changes.
---

# Git — read-only

## Rule

**Never run** a command that modifies git or the remote:

- `git commit`, `git push`, `git add`
- `git reset`, `git rebase`, `git merge`, `git cherry-pick`, `git revert`
- `git stash` (push/pop/drop), creating/deleting branches, tags
- `gh pr create`, `gh repo create`, `gh release create`, etc.

## Allowed

**Strictly read-only** commands: `git status`, `git diff`, `git log`, `git show`, `gh pr view`, etc.

## If the user wants to commit

1. Summarize the changes and suggest a commit message **as text**.
2. Give the commands for the user to run **themselves**.
3. **Do not** run these commands in the agent shell.

Reference: [HARNESS.md](../../../HARNESS.md) § Git.
