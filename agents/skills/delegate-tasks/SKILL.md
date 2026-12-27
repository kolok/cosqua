---
name: delegate-tasks
description: Routes agent work to lighter models (Haiku, Sonnet) or specialized subagents according to task type and complexity. Use when planning work, before delegating or a large exploration, or when the user asks about model choice. Applies to Cursor and Claude Code on COSQUA.
---

# Task delegation (COSQUA)

## Principle

**Simple tasks** are delegated to **less powerful but sufficient models**, or to **specialized subagents**, to keep the main model for architecture and risky changes.

## Quick decision

```
Are one or two commands or edits enough (make fix, a grep, a one-line change)?
  → YES: do it directly, a subagent would cost more
  → NO: continue

Does the task modify auth, permissions, the Prisma schema, import, AI or performance, or is it ambiguous?
  → YES: main model + AGENTS.md
  → NO: continue

Is the result fully determined by the instructions (search, copy, rename)?
  → YES: Haiku
  → NO, but it is bounded, follows an existing pattern and can be checked by a test: Sonnet
  → Otherwise: main model
```

## Cursor

| Need                 | Action                                             |
| -------------------- | -------------------------------------------------- |
| Find code            | `Task` + `explore`, quick                          |
| Targeted fix + tests | Shell `make check` / `pnpm exec vitest run <file>` |
| Security review      | Dedicated skill or subagent                        |

Pick a **fast** model when the UI offers one for a subagent.

## Claude Code

Standing project instruction: delegate small bounded tasks with the `Agent` tool, without waiting for the user to ask, always passing `model` explicitly (otherwise the subagent may inherit the main model).

### Model by complexity

| Complexity | Criteria                                                            | `model`                    |
| ---------- | ------------------------------------------------------------------- | -------------------------- |
| Trivial    | 1 or 2 commands or edits, context already loaded                    | No subagent                |
| Simple     | Mechanical, no decision to make, result easy to check               | `haiku`                    |
| Medium     | Single area, a few files, existing pattern to follow, some judgment | `sonnet`                   |
| High       | Several areas, security, data, design or unknown cause              | Main model (no delegation) |

### Matching by kind of task

| Kind of task                                                         | `subagent_type`   | `model`    |
| -------------------------------------------------------------------- | ----------------- | ---------- |
| Locating code, listing usages or files                               | `Explore`         | `haiku`    |
| Repetitive rename or replacement across several files                | `general-purpose` | `haiku`    |
| Adding FR/EN keys whose text is provided                             | `general-purpose` | `haiku`    |
| Summarizing logs or long test output                                 | `general-purpose` | `haiku`    |
| Understanding a flow across several files                            | `Explore`         | `sonnet`   |
| Writing translations, updating documentation or a skill              | `general-purpose` | `sonnet`   |
| Vitest tests for an existing function, simple Playwright scenario    | `general-purpose` | `sonnet`   |
| Isolated UI component, localized and reproducible bug fix            | `general-purpose` | `sonnet`   |
| CI failure: reading the logs and first hypothesis                    | `general-purpose` | `sonnet`   |
| Server Action, auth, permissions, Prisma, import, AI, performance    | —                 | Main model |
| Architecture, cross-cutting refactor, ambiguous bug, security review | —                 | Main model |

### Rules

- **When in doubt** between two models, take the more capable one. Complexity outranks the kind of task: a rename that changes a public API is no longer a Haiku task.
- **Self-contained prompt**: the subagent starts without context. Give the goal, the paths, the `cosqua-*` skill to read, what it must not touch, the verification command and the expected answer format.
- **Group** small related tasks into a single subagent; run several in parallel only if they do not edit the same files.
- **Check**: the main model reviews the diff and stays responsible for the final `make check`.
- **Escalate**: after a failure, do not retry the same way; move from Haiku to Sonnet, then to the main model.
- **Git**: `no-git-writes` also applies to subagents; say so in the prompt.

## Examples

- **Direct**: `make format`, fixing a typo in a label.
- **Haiku**: "List every call to `requirePermission`", "add these 6 FR/EN keys".
- **Sonnet**: "Write the Vitest tests for this function in `src/lib/`", "create this component modelled on that one".
- **Main model**: new role or permission, schema change + migration, import overhaul, new AI provider.
