import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { lookupShop } from './shopspy/lookup.ts';
import { checkShop } from './shopspy/check.ts';
import { OFFERS_WEEKLY_MS } from './shopspy/routes.ts';
import { API_PORT } from '../shared/config.ts';
import { createWorkspaceRuntime } from './runtime.ts';

// serveStatic resolves paths from the working directory, so run from the project root.
process.chdir(fileURLToPath(new URL('../..', import.meta.url)));

const dev = process.argv.includes('--dev');
const { app, dataDir, shops, backup, offers, policies, funnels, reviews } = createWorkspaceRuntime({
  mcpToken: process.env.BRANDPILOT_MCP_TOKEN?.trim() || undefined,
});

setTimeout(() => backup.runIfDue(), 5_000);
setInterval(() => backup.runIfDue(), 60 * 60 * 1000);

// Tracked shops are re-checked about once a day while the app is open. Each check adds a
// snapshot, which is what builds the product-count, launches and rank lines over time.
const DAY_MS = 24 * 60 * 60 * 1000;
let refreshing = false;
async function refreshTrackedShops() {
  if (refreshing) return;
  refreshing = true;
  try {
    for (const domain of shops.trackedDue(new Date(), DAY_MS - 60 * 60 * 1000)) {
      try {
        await checkShop(domain, { shops, lookup: (d) => lookupShop(d), offers, policies, funnels, offersEveryMs: OFFERS_WEEKLY_MS, reviews, waitForExtras: true });
        console.log(`Daily check done: ${domain}`);
      } catch (error) {
        console.warn(`Daily check failed for ${domain}: ${error instanceof Error ? error.message : error}`);
      }
    }
  } finally {
    refreshing = false;
  }
}
setTimeout(refreshTrackedShops, 30_000);
setInterval(refreshTrackedShops, 60 * 60 * 1000);

app.use('/uploads/*', serveStatic({ root: dataDir }));
if (!dev) {
  if (!existsSync('dist/web/index.html')) {
    console.error('The UI is not built yet. Run "npm start" (it builds first).');
    process.exit(1);
  }
  app.use('/*', serveStatic({ root: 'dist/web' }));
  // Single-page app: unknown non-API paths get the UI.
  app.get('*', serveStatic({ path: 'dist/web/index.html' }));
}

// RESEARCH_DESK_PORT lets a test copy run next to your everyday one.
const port = Number(process.env.RESEARCH_DESK_PORT) || API_PORT;
serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, () => {
  const url = `http://127.0.0.1:${port}`;
  if (dev) {
    console.log(`API running on ${url}`);
    return;
  }
  console.log(`\nBrandPilot is running: ${url}\nMCP endpoint: ${url}/mcp\nPress Ctrl+C to stop.\n`);
  if (!process.argv.includes('--no-open') && process.platform === 'win32') exec(`start "" ${url}`);
});
