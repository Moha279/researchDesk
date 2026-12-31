// Runs the API (restarting on server changes) and the Vite UI dev server together.
import { spawn } from 'node:child_process';
import { DEV_UI_PORT } from '../src/shared/config.ts';

const children = [
  spawn(process.execPath, ['--watch-path=src/server', '--watch-path=src/shared', 'src/server/main.ts', '--dev'], {
    stdio: 'inherit',
  }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' }),
];

console.log(`Open http://127.0.0.1:${DEV_UI_PORT}`);

const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
