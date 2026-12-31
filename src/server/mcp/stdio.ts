import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createWorkspaceRuntime } from '../runtime.ts';
import { createAuthorizedMcpHandler, processJsonRpcLine } from './server.ts';

// Stdio MCP protocol: stdout is strictly JSON-RPC frames; redirect any accidental console.log to stderr.
console.log = (...args: unknown[]) => console.error(...args);
process.chdir(fileURLToPath(new URL('../../..', import.meta.url)));

const { app, db, mcpCodes } = createWorkspaceRuntime();
const envCode = process.env.BRANDPILOT_MCP_CODE?.trim() || undefined;

const handler = createAuthorizedMcpHandler({
  request: (path, init) => app.request(path, init),
  authorize: () => (envCode ? mcpCodes.verify(envCode) : null),
});

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
let chain = Promise.resolve();

rl.on('line', (line) => {
  chain = chain
    .then(async () => {
      const out = await processJsonRpcLine(line, handler);
      if (out !== null) process.stdout.write(`${out}\n`);
    })
    .catch((error) => {
      process.stderr.write(`BrandPilot MCP error: ${error instanceof Error ? error.message : String(error)}\n`);
    });
});

rl.on('close', () => {
  void chain.finally(() => {
    db.close();
    if (process.stdout.writableLength > 0) {
      process.stdout.once('drain', () => process.exit(0));
    } else {
      process.exit(0);
    }
  });
});
