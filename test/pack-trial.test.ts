import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trialFiles } from '../scripts/pack-trial.ts';

test('trialFiles keeps only the allowlisted app, script, and root files', () => {
  const input = [
    'src/server/main.ts',
    'scripts/make-shortcut.ps1',
    'start.cmd',
    'TRY-IT.md',
    'README.md',
    'CHANGELOG.md',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    '.gitignore',
    'data/research.db',
    '.claude/launch.json',
    'test/policies.test.ts',
    'docs/superpowers/specs/x.md',
    'AGENTS.md',
    'CLAUDE.md',
    'trendtrack-study.md',
    '.remember/now.md',
    'notes.md',
    'srcs/x.ts',
    'start.cmd.bak',
    'scripts2/dev.ts',
    'nested/README.md',
  ];

  assert.deepEqual(trialFiles(input), [
    'src/server/main.ts',
    'scripts/make-shortcut.ps1',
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
});
