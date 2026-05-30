import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

interface PackageJson {
  bin?: Record<string, string>;
  files?: string[];
  keywords?: string[];
  pi?: {
    extensions?: string[];
    skills?: string[];
    prompts?: string[];
  };
  scripts?: Record<string, string>;
}

async function readText(path: string): Promise<string> {
  return readFile(path, 'utf8');
}

test('package metadata supports npm link/install and pi package usage', async () => {
  const pkg = JSON.parse(await readText('package.json')) as PackageJson;

  assert.equal(pkg.bin?.advisor, 'dist/src/cli.js');
  assert.equal(pkg.scripts?.prepare, 'npm run build');
  assert.deepEqual(pkg.files, ['dist/src', 'pi', 'README.md', 'package.json']);
  assert.ok(pkg.keywords?.includes('pi-package'));
  assert.deepEqual(pkg.pi?.extensions, ['./pi/extensions']);
  assert.deepEqual(pkg.pi?.skills, ['./pi/skills']);
  assert.deepEqual(pkg.pi?.prompts, ['./pi/prompts']);
});

test('pi package resources describe the advisor workflow', async () => {
  const skill = await readText('pi/skills/advisor-runner/SKILL.md');
  assert.match(skill, /^---\nname: advisor-runner\n/m);
  assert.match(skill, /description: .*stage-gated/m);
  assert.match(skill, /advisor init/);
  assert.match(skill, /advisor merge/);
  assert.match(skill, /do not git commit/i);

  const promptFiles = await readdir('pi/prompts');
  assert.ok(!promptFiles.includes('advisor.md'), 'advisor.md would be shadowed by the /advisor extension command');
  assert.ok(promptFiles.includes('advisor-task.md'));

  const advisorPrompt = await readText('pi/prompts/advisor-task.md');
  assert.match(advisorPrompt, /^---\ndescription: Start an advisor-runner stage-gated workflow/m);
  assert.match(advisorPrompt, /\$ARGUMENTS/);
  assert.match(advisorPrompt, /advisor auto/);
  assert.match(advisorPrompt, /openai-codex\/gpt-5\.5/);

  const stagePrompt = await readText('pi/prompts/advisor-stage.md');
  assert.match(stagePrompt, /^---\ndescription: Execute the current advisor-runner stage/m);
  assert.match(stagePrompt, /executor-prompt\.md/);
  assert.match(stagePrompt, /STAGE_RESULT\.md/);
});

test('pi advisor extension provides command, context, and guardrails', async () => {
  const extension = await readText('pi/extensions/advisor/index.ts');
  assert.match(extension, /registerCommand\("advisor"/);
  assert.match(extension, /before_agent_start/);
  assert.match(extension, /pi\.on\("input"/);
  assert.match(extension, /tool_call/);
  assert.match(extension, /git\s+(?:push|commit)/);
  assert.match(extension, /executor-prompt\.md/);
  assert.match(extension, /openai-codex\/gpt-5\.5/);
  assert.match(extension, /openai-codex\/gpt-5\.4-mini/);
  assert.match(extension, /setModel/);
  assert.match(extension, /modelRegistry\.find/);
  assert.match(extension, /setEditorText/);
  assert.match(extension, /sendUserMessage/);
  assert.match(extension, /autonomous mode/i);
});
