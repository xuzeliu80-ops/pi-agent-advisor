---
description: Execute the current advisor-runner stage
---
请执行当前 advisor-runner stage。

模型要求：使用 Pi Agent 中的 `openai-codex/gpt-5.4-mini` 作为 executor。advisor-runner 扩展在检测到 `executor-prompt.md` 时会自动尝试切换到该模型。

步骤：
1. 读取当前目录下的 `executor-prompt.md`。
2. 只完成该文件指定的当前 stage objective。
3. 严格遵守 allowedFiles / forbiddenFiles。
4. 不要做顺手重构，不要扩大任务范围。
5. 完成后运行 prompt 中列出的 checks。
6. 写入或更新 `STAGE_RESULT.md`，包含 Objective、Changed Files、What Changed、Checks Run、Known Risks、Questions for Advisor。
7. 不要 git commit，不要 git push。

如果无法完成，停止扩大改动范围，在 `STAGE_RESULT.md` 中写明 blockers。
