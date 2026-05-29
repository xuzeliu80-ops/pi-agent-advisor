import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface AdvisorExtensionAPI {
  exec(command: string, args: string[], options?: { cwd?: string; signal?: AbortSignal; timeout?: number }): Promise<{ stdout?: string; stderr?: string; code?: number }>;
  on(event: string, handler: (event: any, ctx: any) => unknown): void;
  registerCommand(name: string, options: { description: string; handler: (args: string, ctx: any) => Promise<void> }): void;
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

export default function advisorExtension(pi: AdvisorExtensionAPI) {
  pi.registerCommand("advisor", {
    description: "Run advisor-runner commands; plan/review switch to advisor model and stage worktrees switch to executor model",
    handler: async (args, ctx) => {
      const parsed = splitArgs(args.trim());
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
