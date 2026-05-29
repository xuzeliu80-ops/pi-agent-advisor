import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface AdvisorExtensionAPI {
  exec(command: string, args: string[], options?: { cwd?: string }): Promise<{ stdout?: string; stderr?: string; code?: number }>;
  on(event: string, handler: (event: any, ctx: any) => unknown): void;
  registerCommand(name: string, options: { description: string; handler: (args: string, ctx: any) => Promise<void> }): void;
}

const EXECUTOR_PROMPT = "executor-prompt.md";
const ADVISOR_CONFIG = path.join(".advisor", "config.json");
const BLOCKED_EXECUTOR_GIT = /git\s+(?:push|commit)\b/;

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

export default function advisorExtension(pi: AdvisorExtensionAPI) {
  pi.registerCommand("advisor", {
    description: "Run advisor-runner commands, or show advisor status/next when no args are provided",
    handler: async (args, ctx) => {
      const parsed = splitArgs(args.trim());
      const commands = parsed.length > 0 ? [parsed] : [["status"], ["next"]];
      const outputs: string[] = [];

      for (const commandArgs of commands) {
        outputs.push(`$ advisor ${commandArgs.join(" ")}`);
        outputs.push(await runAdvisor(pi, ctx.cwd, commandArgs));
      }

      ctx.ui.notify(outputs.join("\n\n"), "info");
    },
  });

  pi.on("before_agent_start", async (event, ctx) => {
    const advisorMode = hasAdvisorState(ctx.cwd);
    const executorMode = hasExecutorPrompt(ctx.cwd);
    if (!advisorMode && !executorMode) return;

    const sections = [
      "Advisor-runner mode is active.",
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
