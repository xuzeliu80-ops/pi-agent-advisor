---
description: Start an advisor-runner stage-gated workflow
argument-hint: "<task>"
---
请使用 advisor-runner 的 stage-gated workflow 处理下面任务：

$ARGUMENTS

要求：
- 先检查当前仓库是否已经有 `.advisor/` 状态。
- 如果尚未初始化，运行 `advisor init`。
- 生成规划提示：`advisor plan "$ARGUMENTS"`。
- 不要直接修改业务代码，除非已经处于某个 stage worktree 且有 `executor-prompt.md`。
- 如果已有 plan 或 stage 状态，优先运行 `advisor status` 和 `advisor next` 判断下一步。
- 每个 stage 必须经过 collect、review、apply-review，只有 READY_TO_MERGE 才能 merge。
