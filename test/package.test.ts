import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

interface PackageJson {
  bin?: Record<string, string>;
  files?: string[];
  scripts?: Record<string, string>;
}

test('package metadata supports npm link/install usage', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8')) as PackageJson;

  assert.equal(pkg.bin?.advisor, 'dist/src/cli.js');
  assert.equal(pkg.scripts?.prepare, 'npm run build');
  assert.deepEqual(pkg.files, ['dist/src', 'README.md', 'package.json']);
});
