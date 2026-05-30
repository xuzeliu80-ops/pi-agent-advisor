---
description: Start an advisor-runner stage-gated workflow
argument-hint: "<task>"
---
请使用 advisor-runner 的 stage-gated workflow 自动处理下面任务：

$ARGUMENTS

Pi Agent 模型分工：
- Advisor / planner / reviewer：`openai-codex/gpt-5.5`
- Executor：`openai-codex/gpt-5.4-mini`

要求：
- 最简单方式：执行 `/advisor $ARGUMENTS` 或 `/advisor auto $ARGUMENTS`，让扩展启动 autonomous mode。
- 如果你已经在执行 autonomous mode，不要要求用户手动复制 plan/review prompt；你应自己运行 advisor CLI、写 `plan.json` / `review.json`、执行 stage、collect/review/apply-review/merge。
- 如果已有 plan 或 stage 状态，优先运行 `advisor status` 和 `advisor next` 判断下一步并从中断处恢复。
- 不要直接修改业务代码，除非已经处于某个 stage worktree 且有 `executor-prompt.md`。
- 每个 stage 必须经过 collect、review、apply-review，只有 READY_TO_MERGE 才能 merge。
- 禁止 git push；executor worktree 内禁止 git commit。
