# advisor-runner

MVP stage-gated coding agent orchestrator for local Git repositories.

`advisor-runner` does not call LLM APIs. It creates files and prompts that let you coordinate a strong planning/review model with a cheaper executor model or coding agent such as Pi Agent.

## What it does

- Creates `.advisor/config.json` and `.advisor/stages/*` state files.
- Generates a planning prompt for a strong advisor model.
- Loads a structured `plan.json`.
- Creates one Git branch/worktree per stage.
- Generates executor, review, fix, and replan prompts.
- Collects diff, test logs, stage result summaries, and status metadata.
- Allows squash merge only after a `PASS` review has been applied.

It never runs `git push` and does not delete worktrees unless `advisor merge <stage-id> --cleanup` is used.

## Install / develop

```bash
npm install
npm run build
npm test
```

## Use as a Pi package

This repository is also a Pi package. It exposes:

- a Pi extension with `/advisor` command and executor-worktree guardrails;
- an `advisor-runner` skill that teaches Pi when to use the stage-gated workflow;
- `/advisor-task` and `/advisor-stage` prompt templates for starting a task or executing a stage.

Install from a local checkout while developing:

```bash
pi install ./path/to/advisor-runner
```

Or install project-locally so a repository can share the package with teammates:

```bash
pi install -l ./path/to/advisor-runner
```

After installation, the simplest Pi workflow is one command:

```text
/advisor 修复 xxx bug，并补充测试
```

You can also say in natural language, for example `用 advisor 模式修复 xxx bug`. This starts advisor-runner autonomous mode: Pi initializes/resumes advisor state, writes/loads a plan, executes stages in worktrees, collects/reviews artifacts, applies review JSON, and merges PASS stages. Manual commands are still available:

```text
/advisor init
/advisor plan "修复 xxx bug，并补充测试"
/advisor status
/advisor next
```

Model defaults are tuned for Pi Agent's OpenAI subscription-backed provider:

- advisor/planner/reviewer: `openai-codex/gpt-5.5`
- day-to-day executor: `openai-codex/gpt-5.4-mini`

`/advisor <task>`, `/advisor auto <task>`, or natural language containing advisor mode intent switches to the advisor model and asks Pi to drive the full stage-gated workflow. `/advisor plan ...` and `/advisor review ...` remain available for manual mode; they switch to the advisor model and place the generated prompt in the editor. When Pi is opened inside an advisor-generated worktree containing `executor-prompt.md`, the extension switches to the executor model, injects stage context, and blocks `git commit` / `git push` from that executor session.

The extension owns the `/advisor` command name. The natural-language startup prompt is available as `/advisor-task` to avoid a Pi command/template name collision.

During development you can run the CLI with:

```bash
node dist/src/cli.js --help
```

For local use with Pi Agent or other shells, link the CLI globally:

```bash
npm link
advisor --help
```

## Minimal workflow

Autonomous Pi workflow from the target Git repository:

```text
/advisor 修复 xxx bug，并补充测试
```

Manual shell workflow from the target Git repository:

```bash
advisor init
```

Generate a planning prompt:

```bash
advisor plan "修复 xxx bug，并补充测试"
```

Give `.advisor/plan-prompt.md` to the high-intelligence planner model. Save its JSON-only response as `plan.json`, then load it:

```bash
advisor load-plan ./plan.json
```

Start the first stage:

```bash
advisor start stage-001
```

This creates a branch like `advisor/stage-001`, a worktree under the configured `worktreeRoot`, and writes the executor prompt to both:

```text
.advisor/stages/stage-001/executor-prompt.md
<stage-worktree>/executor-prompt.md
```

Enter the generated worktree and ask Pi Agent or another executor:

```text
请按照 executor-prompt.md 完成当前 stage。
```

The executor should modify files, run checks, and create `STAGE_RESULT.md`. It should not commit or push.

Return to the main repository and collect artifacts:

```bash
advisor collect stage-001
```

Generate a review prompt:

```bash
advisor review stage-001
```

Give `.advisor/stages/stage-001/review-prompt.md` to the high-intelligence advisor model. Save its JSON-only response as `review.json`, then apply it:

```bash
advisor apply-review stage-001 ./review.json
```

If the review decision is `PASS`, the stage becomes `READY_TO_MERGE`:

```bash
advisor merge stage-001
```

Then ask for the next step:

```bash
advisor next
```

## Commands

```text
advisor init [--force] [--base-branch <branch>] [--executor-model <provider/model>] [--advisor-model <provider/model>]
advisor plan "<task>"
advisor plan --from-file <plan.json>
advisor load-plan <path>
advisor start <stage-id>
advisor collect <stage-id>
advisor review <stage-id>
advisor apply-review <stage-id> <review-file>
advisor merge <stage-id> [--cleanup]
advisor status
advisor next
```

## State layout

```text
.advisor/
  config.json
  plan.json
  plan-prompt.md
  stages/
    stage-001/
      stage.json
      status.json
      executor-prompt.md
      result.md
      diff.patch
      test.log
      review-prompt.md
      review.md
      fix-prompt.md
      replan-prompt.md
```

## Status values

- `PENDING`
- `STARTED`
- `COLLECTED`
- `NEEDS_REVIEW_ATTENTION`
- `NEEDS_FIX`
- `REPLAN_REQUIRED`
- `READY_TO_MERGE`
- `MERGED`
- `ABORTED`
