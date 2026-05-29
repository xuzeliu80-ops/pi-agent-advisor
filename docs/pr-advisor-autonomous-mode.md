# PR: Advisor autonomous mode and reliable uncommitted diff merge

## Summary

This PR improves `advisor-runner` Pi package usability by making `/advisor <task>` start an autonomous stage-gated workflow instead of requiring the user to manually copy planning/review prompts or repeatedly invoke advisor commands.

It also fixes stage merge behavior so collected executor worktree diffs can be applied directly from `diff.patch`, including uncommitted executor changes.

## Changes

- Add autonomous `/advisor <task>` / `/advisor auto <task>` routing in the Pi extension.
- Add natural-language advisor intent routing, e.g. `用 advisor 模式修复 xxx`.
- Generate a full autonomous workflow prompt that tells Pi to:
  - initialize or resume advisor state,
  - write/load `plan.json`,
  - execute stages in worktrees,
  - write `STAGE_RESULT.md`,
  - collect/review/apply review JSON,
  - merge PASS stages with cleanup,
  - never run `git push`.
- Update README, skill docs, and `/advisor-task` prompt to describe autonomous mode.
- Rename documented task prompt usage to `/advisor-task` to avoid confusion with the extension-owned `/advisor` command.
- Change merge implementation to apply collected `diff.patch` to the index before committing, instead of relying on branch squash merge.
- Force-remove advisor worktrees during cleanup.
- Add regression test coverage for merging collected uncommitted executor diffs.

## Why

The prior workflow still depended on manual prompt copying and repeated user commands for plan/review steps. The intended user experience is a single Pi command or natural-language instruction that lets Pi drive the advisor CLI loop autonomously while preserving stage gates and review checkpoints.

The merge fix is needed because executor worktree changes are intentionally not committed inside the worktree. Applying the collected patch makes `advisor merge` work with the actual collected artifact.

## Testing

```bash
npm test
```

Result: 14/14 tests passing.

## Risks / Notes

- The advisor CLI still does not call LLM APIs itself; autonomous behavior is driven by Pi via extension-generated prompts.
- Natural-language routing avoids obvious help/question intents, but future tuning may be needed if false positives appear.
- No `git push` is performed by this PR.
