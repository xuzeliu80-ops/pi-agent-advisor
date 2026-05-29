import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface AdvisorExtensionAPI {
  exec(command: string, args: string[], options?: { cwd?: string; signal?: AbortSignal; timeout?: number }): Promise<{ stdout?: string; stderr?: string; code?: number }>;
  on(event: string, handler: (event: any, ctx: any) => unknown): void;
  registerCommand(name: string, options: { description: string; handler: (args: string, ctx: any) => Promise<void> }): void;
  sendUserMessage(content: string, options?: { deliverAs?: "steer" | "followUp" | "nextTurn" }): void;
  setModel(model: unknown): Promise<boolean> | boolean;
}

interface AdvisorConfigFragment {
  executorModelName?: string;
  advisorModelName?: string;
}

const DEFAULT_EXECUTOR_MODEL = "openai-codex/gpt-5.4-mini";
const DEFAULT_ADVISOR_MODEL = "openai-codex/gpt-5.5";
const EXECUTOR_PROMPT = "executor-prompt.md";
const ADVISOR_CONFIG = path.join(".advisor", "config.json");
const BLOCKED_EXECUTOR_GIT = /git\s+(?:push|commit)\b/;
const ADVISOR_INTENT = /\b(advisor|plan-prompt|review-prompt|plan\.json|review\.json|load-plan|apply-review)\b|规划|审查|复审|计划/iu;
const NATURAL_AUTO_INTENT = /(?:用|使用|启用|进入).{0,12}advisor|advisor\s*(?:模式|mode)|advisor-runner\s*(?:模式|mode)/iu;
const QUESTION_INTENT = /(?:怎么|如何|怎样|什么是|说明|介绍|帮助|help|usage|how\s+to|what\s+is)/iu;
const CLI_COMMANDS = new Set(["init", "plan", "load-plan", "start", "collect", "review", "apply-review", "merge", "status", "next", "--help", "-h"]);
const AUTO_COMMANDS = new Set(["auto", "task", "run"]);

function packageRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
}

function localCliPath(): string | undefined {
  const candidate = path.join(packageRoot(), "dist", "src", "cli.js");
  return existsSync(candidate) ? candidate : undefined;
}

function splitArgs(input: string): string[] {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|\S+/g;
  for (const match of input.matchAll(pattern)) {
    args.push(match[1] ?? match[2] ?? match[0]);
  }
  return args;
}

async function runAdvisor(pi: AdvisorExtensionAPI, cwd: string, args: string[]): Promise<string> {
  const cli = localCliPath();
  const command = cli ? process.execPath : "advisor";
  const commandArgs = cli ? [cli, ...args] : args;
  const { stdout, stderr, code } = await pi.exec(command, commandArgs, { cwd });
  const output = [stdout, stderr].filter(Boolean).join("\n").trim();
  if (code !== 0) {
    throw new Error(output || `advisor ${args.join(" ")} failed with exit code ${code}`);
  }
  return output || "advisor completed.";
}

function hasAdvisorState(cwd: string): boolean {
  return existsSync(path.join(cwd, ADVISOR_CONFIG));
}

function hasExecutorPrompt(cwd: string): boolean {
  return existsSync(path.join(cwd, EXECUTOR_PROMPT));
}

function readExecutorContext(cwd: string): string {
  if (!hasExecutorPrompt(cwd)) return "";
  const text = readFileSync(path.join(cwd, EXECUTOR_PROMPT), "utf8");
  return text.length > 6000 ? `${text.slice(0, 6000)}\n\n[executor-prompt.md truncated]` : text;
}

function readAdvisorConfig(cwd: string): AdvisorConfigFragment {
  const configPath = path.join(cwd, ADVISOR_CONFIG);
  if (!existsSync(configPath)) return {};
  try {
    return JSON.parse(readFileSync(configPath, "utf8")) as AdvisorConfigFragment;
  } catch {
    return {};
  }
}

function executorModelFromPrompt(cwd: string): string | undefined {
  if (!hasExecutorPrompt(cwd)) return undefined;
  const prompt = readExecutorContext(cwd);
  return /Recommended Pi Agent executor model:\s*([^\s]+)/.exec(prompt)?.[1];
}

function modelForRole(cwd: string, role: "advisor" | "executor"): string {
  const config = readAdvisorConfig(cwd);
  if (role === "advisor") return config.advisorModelName ?? DEFAULT_ADVISOR_MODEL;
  return config.executorModelName ?? executorModelFromPrompt(cwd) ?? DEFAULT_EXECUTOR_MODEL;
}

function splitModelRef(modelRef: string): { provider: string; id: string } {
  const slash = modelRef.indexOf("/");
  if (slash === -1) return { provider: "openai-codex", id: modelRef };
  return { provider: modelRef.slice(0, slash), id: modelRef.slice(slash + 1) };
}

async function setRoleModel(pi: AdvisorExtensionAPI, ctx: any, role: "advisor" | "executor"): Promise<void> {
  const modelRef = modelForRole(ctx.cwd, role);
  const { provider, id } = splitModelRef(modelRef);
  const model = ctx.modelRegistry.find(provider, id);
  if (!model) {
    ctx.ui?.notify?.(`advisor-runner could not find model ${modelRef}; use /model manually.`, "warning");
    return;
  }

  const ok = await pi.setModel(model);
  if (!ok) {
    ctx.ui?.notify?.(`advisor-runner could not activate ${modelRef}; login or choose a model manually.`, "warning");
    return;
  }

  ctx.ui?.setStatus?.("advisor-runner-model", `${role}: ${modelRef}`);
}

function promptPathForCommand(cwd: string, args: string[]): string | undefined {
  const [command, stageId] = args;
  if (command === "plan") return path.join(cwd, ".advisor", "plan-prompt.md");
  if (command === "review" && stageId) return path.join(cwd, ".advisor", "stages", stageId, "review-prompt.md");
  return undefined;
}

async function loadGeneratedPrompt(cwd: string, args: string[]): Promise<string | undefined> {
  const promptPath = promptPathForCommand(cwd, args);
  if (!promptPath || !existsSync(promptPath)) return undefined;
  return readFileSync(promptPath, "utf8");
}

async function primeAdvisorPrompt(pi: AdvisorExtensionAPI, ctx: any, args: string[]): Promise<string | undefined> {
  const prompt = await loadGeneratedPrompt(ctx.cwd, args);
  if (!prompt) return undefined;

  await setRoleModel(pi, ctx, "advisor");
  if (ctx.hasUI !== false && ctx.ui?.setEditorText) {
    ctx.ui.setEditorText(prompt);
    return "Switched to advisor model and placed the generated advisor prompt in the editor.";
  }

  return "Generated advisor prompt is ready; open the prompt file shown above and send it with the advisor model.";
}

function autonomousTaskFromArgs(args: string[]): string | undefined {
  if (args.length === 0) return undefined;
  if (AUTO_COMMANDS.has(args[0])) return args.slice(1).join(" ").trim();
  if (!CLI_COMMANDS.has(args[0])) return args.join(" ").trim();
  return undefined;
}

function generateAutonomousPrompt(task: string): string {
  return `请进入 advisor-runner autonomous mode，自动完成下面任务，不要让我手动复制 plan/review prompt 或反复输入 advisor 命令。

任务：
${task}

执行规则：
1. 使用 bash/read/edit/write 等工具自行运行 advisor CLI 和修改文件；优先用 \`advisor status\` / \`advisor next\` 判断是否已有进度并从中断处恢复。
2. 如果当前仓库还没有 \`.advisor/config.json\`，先运行 \`advisor init\`。
3. 如果还没有 \`.advisor/plan.json\`，直接根据任务编写一个简洁、可审查、可回滚的 \`plan.json\`，然后运行 \`advisor load-plan ./plan.json\`。不要要求用户把 prompt 发给另一个模型。
4. 对每个 stage：运行 \`advisor start <stage-id>\`，进入生成的 worktree，读取 \`executor-prompt.md\`，只完成当前 stage objective，遵守 allowedFiles/forbiddenFiles，不做顺手重构。
5. stage 完成后写入或更新 \`STAGE_RESULT.md\`，运行要求的 checks；不要在 executor worktree 中 git commit 或 git push。
6. 回到主仓库运行 \`advisor collect <stage-id>\`，再进行只读审查。请你自己基于 diff/result/test log 写出 \`review.json\`，运行 \`advisor apply-review <stage-id> ./review.json\`。
7. 如果 NEEDS_FIX，只修 blocking issues 并重复 collect/review/apply-review；如果 PASS，运行 \`advisor merge <stage-id> --cleanup\`；如果需要 REPLAN 或遇到高风险，停下来说明原因。
8. 全程禁止 git push。遇到 merge conflict、凭证/权限问题、需求歧义会导致错误实现时，再向用户提问。

现在开始执行。`;
}

async function launchAutonomousMode(pi: AdvisorExtensionAPI, ctx: any, task: string): Promise<void> {
  await setRoleModel(pi, ctx, "advisor");
  await ctx.waitForIdle?.();
  pi.sendUserMessage(generateAutonomousPrompt(task));
  ctx.ui?.notify?.("Advisor autonomous mode started. I will run the stage-gated workflow from here.", "info");
}

function shouldRouteNaturalInputToAutonomousMode(text: string): boolean {
  return NATURAL_AUTO_INTENT.test(text) && !QUESTION_INTENT.test(text);
}

export default function advisorExtension(pi: AdvisorExtensionAPI) {
  pi.registerCommand("advisor", {
    description: "Run advisor-runner commands, or use /advisor <task> to let Pi drive the workflow automatically",
    handler: async (args, ctx) => {
      const parsed = splitArgs(args.trim());
      const autonomousTask = autonomousTaskFromArgs(parsed);
      if (autonomousTask !== undefined) {
        if (!autonomousTask) {
          ctx.ui?.notify?.("Usage: /advisor <task> or /advisor auto <task>", "warning");
          return;
        }
        await launchAutonomousMode(pi, ctx, autonomousTask);
        return;
      }

      const commands = parsed.length > 0 ? [parsed] : [["status"], ["next"]];
      const outputs: string[] = [];

      for (const commandArgs of commands) {
        outputs.push(`$ advisor ${commandArgs.join(" ")}`);
        outputs.push(await runAdvisor(pi, ctx.cwd, commandArgs));
        const primeMessage = await primeAdvisorPrompt(pi, ctx, commandArgs);
        if (primeMessage) outputs.push(primeMessage);
      }

      ctx.ui.notify(outputs.join("\n\n"), "info");
    },
  });

  pi.on("input", async (event, ctx) => {
    if (event.source === "extension") return { action: "continue" };
    const text = String(event.text ?? "").trim();
    if (!shouldRouteNaturalInputToAutonomousMode(text)) return { action: "continue" };

    await setRoleModel(pi, ctx, "advisor");
    return { action: "transform", text: generateAutonomousPrompt(text) };
  });

  pi.on("before_agent_start", async (event, ctx) => {
    const advisorMode = hasAdvisorState(ctx.cwd);
    const executorMode = hasExecutorPrompt(ctx.cwd);
    if (!advisorMode && !executorMode) return;

    if (executorMode) {
      await setRoleModel(pi, ctx, "executor");
    } else if (advisorMode && ADVISOR_INTENT.test(event.prompt ?? "")) {
      await setRoleModel(pi, ctx, "advisor");
    }

    const sections = [
      "Advisor-runner mode is active.",
      `Advisor model: ${modelForRole(ctx.cwd, "advisor")}`,
      `Executor model: ${modelForRole(ctx.cwd, "executor")}`,
      "Use advisor status and advisor next to decide stage workflow steps.",
      "Do not bypass collect/review/apply-review/merge gates.",
    ];

    if (executorMode) {
      sections.push(
        "This directory contains executor-prompt.md and should be treated as an executor worktree.",
        "Only implement the current stage objective, respect allowedFiles/forbiddenFiles, update STAGE_RESULT.md, and do not git commit or git push.",
        "Current executor prompt:",
        readExecutorContext(ctx.cwd),
      );
    }

    return {
      systemPrompt: `${event.systemPrompt}\n\n## Advisor Runner Context\n${sections.join("\n")}`,
    };
  });

  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName !== "bash") return;
    const input = event.input as { command?: string };
    const command = input.command ?? "";
    if (hasExecutorPrompt(ctx.cwd) && BLOCKED_EXECUTOR_GIT.test(command)) {
      return {
        block: true,
        reason: "advisor-runner executor worktrees must not run git commit or git push. Finish with STAGE_RESULT.md, then collect/review from the main repo.",
      };
    }
  });
}
