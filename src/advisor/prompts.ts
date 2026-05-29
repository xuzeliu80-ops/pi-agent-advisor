import type { AdvisorConfig, AdvisorPlan, PlanStage, ReviewPromptInput, ReviewResult } from './types.js';

export function generatePlanPrompt(task: string, config: AdvisorConfig): string {
  return `# Advisor Planning Prompt

You are the strong advisor/planner for a stage-gated coding workflow.

User task:
${task}

Repository base branch: ${config.baseBranch}
Recommended advisor model in Pi Agent: ${config.advisorModelName}
Recommended executor model in Pi Agent: ${config.executorModelName}

Create a structured plan.json that splits the task into reviewable, testable, independently reversible stages.
Do not make stages too tiny, and do not make them too large. Each stage should be a coherent unit that can be implemented, tested, reviewed, and rolled back independently.

Global constraints:
- 不要引入不必要的新依赖
- 不要做和任务无关的重构
- 每个 stage 必须可独立审查和回滚
- Prefer narrow allowedFiles and explicit forbiddenFiles.
- Use checks that can run locally.

Output requirements:
- Output JSON only.
- Do not include markdown fences.
- Do not include explanation text.
- The JSON must match this schema exactly:

{
  "task": "用户任务",
  "baseBranch": "${config.baseBranch}",
  "globalConstraints": [
    "不要引入不必要的新依赖",
    "不要做和任务无关的重构",
    "每个 stage 必须可独立审查和回滚"
  ],
  "stages": [
    {
      "id": "stage-001",
      "title": "简短标题",
      "objective": "当前阶段目标",
      "allowedFiles": ["src/**", "tests/**"],
      "forbiddenFiles": ["package-lock.json"],
      "checks": ["npm test"],
      "reviewLevel": "normal",
      "maxDiffLines": ${config.maxDiffLines},
      "maxChangedFiles": ${config.maxChangedFiles}
    }
  ]
}
`;
}

export function generateExecutorPrompt(task: string, stage: PlanStage, config: AdvisorConfig): string {
  return `# Executor Prompt: ${stage.id} ${stage.title}

You are the low-cost executor. You must only execute the current stage.

Overall task:
${task}

Current stage objective:
${stage.objective}

Recommended Pi Agent executor model: ${config.executorModelName}

Allowed files:
${formatList(stage.allowedFiles)}

Forbidden files:
${formatList(stage.forbiddenFiles)}

Checks to run:
${formatList(stage.checks.length > 0 ? stage.checks : config.testCommand ? [config.testCommand] : ['No configured checks; run the smallest relevant local validation you can.'])}

Rules:
- Only execute the current stage.
- Do not do opportunistic refactors or unrelated cleanup.
- Do not modify files outside allowedFiles.
- Do not modify forbiddenFiles.
- If the objective cannot be completed within this stage, do not expand scope. Write blockers instead.
- Run the checks before handing back.
- Do not git commit.
- Do not git push.

When finished, create or update STAGE_RESULT.md in the worktree with these sections:

## Objective

## Changed Files

## What Changed

## Checks Run

## Known Risks

## Questions for Advisor
`;
}

export function generateReviewPrompt(input: ReviewPromptInput): string {
  return `# Advisor Review Prompt: ${input.stage.id} ${input.stage.title}

You are the strong advisor and a read-only reviewer. Do not rewrite complete code. Review only this stage in context.

Overall task:
${input.planTask}

Stage objective:
${input.stage.objective}

allowedFiles:
${formatList(input.stage.allowedFiles)}

forbiddenFiles:
${formatList(input.stage.forbiddenFiles)}

checks:
${formatList(input.stage.checks)}

Changed files (${input.changedFiles.length}):
${formatList(input.changedFiles)}

Diff lines: ${input.diffLines}

Review rules:
- Do not propose broad refactors unrelated to this stage objective.
- If the diff modifies forbiddenFiles or goes outside allowedFiles without a strong justification, decide NEEDS_FIX or ABORT.
- If tests failed, decide NEEDS_FIX unless the failure is unrelated to this stage and there is a clear reason.
- If this stage exposes a flaw in the original plan, decide REPLAN.
- If there is high-risk breakage, decide ABORT.
- PASS only when the objective is met, tests are reasonable, and there are no obvious blocking issues.

Write your response to review.md as JSON only, with this exact shape:

{
  "decision": "PASS | NEEDS_FIX | REPLAN | ABORT",
  "summary": "一句话总结",
  "blockingIssues": [
    {
      "severity": "high | medium | low",
      "file": "相关文件，可为空",
      "issue": "问题描述",
      "requiredFix": "必须怎么修"
    }
  ],
  "nonBlockingSuggestions": [
    "建议，但不阻塞合并"
  ],
  "nextAction": "下一步应该做什么"
}

## Stage result.md

${input.result}

## diff.patch

${input.diff}

## test.log

${input.testLog}
`;
}

export function generateFixPrompt(stage: PlanStage, review: ReviewResult): string {
  return `# Executor Fix Prompt: ${stage.id} ${stage.title}

You are the low-cost executor. Only fix the blocking issues listed below.

Stage objective:
${stage.objective}

Allowed files:
${formatList(stage.allowedFiles)}

Forbidden files:
${formatList(stage.forbiddenFiles)}

Blocking issues:
${review.blockingIssues.map((issue, index) => `${index + 1}. [${issue.severity}] ${issue.file || '(no file)'}\n   Issue: ${issue.issue}\n   Required fix: ${issue.requiredFix}`).join('\n') || '- None'}

Rules:
- Only fix the blocking issues.
- Do not expand the change scope.
- Do not perform unrelated refactors.
- Re-run checks after fixing.
- Update STAGE_RESULT.md.
- Do not git commit.
- Do not git push.
`;
}

export function generateReplanPrompt(plan: AdvisorPlan, stage: PlanStage, diffSummary: string, review: ReviewResult): string {
  return `# Advisor Replan Prompt

The current stage requires replanning.

Original plan:
${JSON.stringify(plan, null, 2)}

Current stage:
${JSON.stringify(stage, null, 2)}

Diff summary:
${diffSummary}

Review result:
${JSON.stringify(review, null, 2)}

Please output an updated plan.json as JSON only. Preserve stages that are already completed and merged unless there is a strong reason to change them. Do not throw away the whole plan without justification.
`;
}

function formatList(items: string[]): string {
  return items.length === 0 ? '- (none)' : items.map((item) => `- ${item}`).join('\n');
}
