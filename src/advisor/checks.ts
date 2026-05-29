import { runShell } from './git.js';

export async function runChecks(cwd: string, commands: string[]): Promise<string> {
  if (commands.length === 0) return 'No checks configured.\n';

  const chunks: string[] = [];
  for (const command of commands) {
    chunks.push(`$ ${command}\n`);
    const started = new Date().toISOString();
    const result = await runShell(cwd, command);
    chunks.push(`started: ${started}\nexitCode: ${result.exitCode}\n`);
    if (result.stdout) chunks.push(`\n[stdout]\n${result.stdout}\n`);
    if (result.stderr) chunks.push(`\n[stderr]\n${result.stderr}\n`);
    chunks.push('\n---\n');
  }
  return chunks.join('');
}
