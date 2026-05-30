---
name: advisor-runner
description: Use for stage-gated coding workflows with advisor-runner, especially when a task should be planned, implemented, reviewed, and merged stage by stage.
---

# Advisor Runner

Use this skill when the user wants a durable advisor mode, a strong-planner/cheap-executor workflow, or a stage-gated implementation process.

## Pi Agent Model Split

Use Pi Agent's OpenAI subscription-backed provider models:

- Advisor / planner / reviewer: `openai-codex/gpt-5.5`
- Day-to-day executor: `openai-codex/gpt-5.4-mini`

The package's `/advisor` extension command owns that command name. Use `/advisor <task>`, `/advisor auto <task>`, or natural language like `用 advisor 模式...` when the user wants Pi to drive the workflow automatically. Do not rely on a prompt template named `/advisor`; use `/advisor ...` for CLI orchestration and `/advisor-task` for the natural-language startup template.

## Workflow

Preferred low-friction workflow from the target repository:

```text
/advisor <task>
```

or:

```text
/advisor auto <task>
```

Natural language like `用 advisor 模式修复 xxx` also routes to autonomous mode. This queues an autonomous instruction for Pi. Pi should run the advisor CLI itself, write `plan.json` and `review.json` itself, execute stages, collect artifacts, review diffs, apply review decisions, and merge PASS stages without asking the user to copy prompts.

Manual workflow remains available:

1. Initialize state if needed: `/advisor init`.
2. Generate a planning prompt: `/advisor plan "<task>"`; the extension switches to the advisor model and places the generated prompt in the editor.
3. Ask the strong advisor/planner model to produce JSON only, then save the result as `plan.json`.
4. Load the plan: `/advisor load-plan ./plan.json`.
5. Start one stage: `/advisor start stage-001`.
6. In the generated worktree, follow `executor-prompt.md` exactly.
7. After execution, return to the main repo and run `/advisor collect stage-001`.
8. Generate review packet: `/advisor review stage-001`; the extension switches to the advisor model and places the review prompt in the editor.
9. Apply review JSON: `/advisor apply-review stage-001 ./review.json`.
10. Only if status is READY_TO_MERGE, run `/advisor merge stage-001 --cleanup`.
11. Continue with `/advisor next`.

## Executor Rules

When working from an `executor-prompt.md`:

- Execute only the current stage objective.
- Respect allowedFiles and forbiddenFiles.
- Do not expand scope or do opportunistic refactors.
- Do not git commit.
- Do not git push.
- Run the requested checks when possible.
- Write or update `STAGE_RESULT.md` with Objective, Changed Files, What Changed, Checks Run, Known Risks, and Questions for Advisor.

## Review Rules

When reviewing:

- Treat the advisor as read-only.
- Prefer NEEDS_FIX for blocking issues, REPLAN for plan errors, ABORT for high-risk damage, and PASS only when the stage objective is complete and checks are reasonable.
- Do not suggest broad unrelated refactors.
