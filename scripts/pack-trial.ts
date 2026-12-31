// Builds a clean trial zip from committed files only.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TRIAL_FOLDER = 'Research Desk';

const ROOT_FILES = new Set([
  'start.cmd',
  'TRY-IT.md',
  'README.md',
  'CHANGELOG.md',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  '.gitignore',
]);

/** Keep only the files needed to run Research Desk on a tester's PC. */
export function trialFiles(paths: string[]): string[] {
  return paths.filter(
    (p) => p.startsWith('src/') || p.startsWith('scripts/') || ROOT_FILES.has(p),
  );
}

function main() {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const zipName = `research-desk-trial-${pkg.version}.zip`;

  const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
  if (dirty) {
    console.warn('Warning: you have uncommitted changes. Uncommitted changes are NOT in the zip.');
  }

  // The file list comes from HEAD, like the archive, so staged-but-uncommitted files can't break it.
  const tracked = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const files = trialFiles(tracked);
  if (files.length === 0) {
    throw new Error('No trial files matched the files in HEAD.');
  }

  // A fixed folder name (no version) so an update unzips over the same folder and keeps data\.
  execFileSync(
    'git',
    ['archive', '--format=zip', `--prefix=${TRIAL_FOLDER}/`, '-o', zipName, 'HEAD', '--', ...files],
    { stdio: 'inherit' },
  );

  console.log(`Created ${resolve(zipName)} (${files.length} files).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main();
}
