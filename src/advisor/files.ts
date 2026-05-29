import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function advisorDir(root: string): string {
  return path.join(root, '.advisor');
}

export function stagesDir(root: string): string {
  return path.join(advisorDir(root), 'stages');
}

export function stageDir(root: string, stageId: string): string {
  return path.join(stagesDir(root), stageId);
}

export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

export async function readJson<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

export async function writeJson(filePath: string, value: unknown): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function resolveFromRoot(root: string, value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(root, value);
}
