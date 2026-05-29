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

From the target Git repository:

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
advisor init [--force] [--base-branch <branch>]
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
