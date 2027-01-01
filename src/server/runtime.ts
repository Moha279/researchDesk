import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { openDatabase } from './db.ts';
import { createRepo } from './repo.ts';
import { createApp } from './app.ts';
import { createShopsRepo } from './shopspy/shops-repo.ts';
import { httpFetcher } from './shopspy/lookup.ts';
import { checkOffers } from './offers/offer-check.ts';
import { checkPolicies } from './policies/policies-repo.ts';
import { checkFunnels } from './funnels/funnels-repo.ts';
import { checkReviews } from './reviews.ts';
import { createRateCache } from './fx.ts';
import { loadHistory } from './wayback.ts';
import { createBackupService } from './backup.ts';
import { createDiscoverRepo } from './discover/discover-repo.ts';
import { createTrancoService } from './discover/tranco.ts';
import { createAgeReader } from './store-age.ts';
import { createMcpCodes } from './mcp/codes.ts';
import type { ShopProduct } from '../shared/shop.ts';

/** Shared local workspace runtime wired identically for both HTTP (`main.ts`) and stdio (`mcp/stdio.ts`). */
export function createWorkspaceRuntime(opts?: { mcpToken?: string; port?: number }) {
  // Everything you save lives here. RESEARCH_DESK_DATA points somewhere else (used for test runs).
  const dataDir = relative(process.cwd(), resolve(process.env.RESEARCH_DESK_DATA ?? 'data')) || '.';
  const uploadsDir = join(dataDir, 'uploads');
  mkdirSync(uploadsDir, { recursive: true });

  const db = openDatabase(join(dataDir, 'research.db'));
  const repo = createRepo(db);
  const shops = createShopsRepo(db);
  // Backups live outside the project so deleting or re-downloading it never loses them. Not in
  // Documents: Windows "Controlled folder access" silently blocks programs from writing there.
  const backupRoot = resolve(process.env.RESEARCH_DESK_BACKUPS ?? join(homedir(), 'Research Desk backups'));
  const backup = createBackupService(db, { uploadsDir, backupRoot });
  const rateCache = createRateCache();
  const offers = (domain: string) => checkOffers(domain, { shops });
  const policies = (domain: string) => checkPolicies(domain, { shops });
  const funnels = (domain: string) => checkFunnels(domain, { shops });
  const reviews = (domain: string, products: ShopProduct[]) => checkReviews(domain, products, { shops });
  const discoverRepo = createDiscoverRepo(db);
  const tranco = createTrancoService({ repo: discoverRepo, dataDir });
  const ages = createAgeReader({ db });
  const mcpCodes = createMcpCodes(db);

  const app = createApp({
    repo,
    uploadsDir,
    shops: {
      shops,
      offers,
      policies,
      funnels,
      reviews,
      rates: () => rateCache.get(),
      history: (domain) => loadHistory(db, domain, { fetcher: httpFetcher, now: new Date() }),
      onShopViewed: (domain) => ages.queue([domain], { first: true }),
    },
    backup,
    discover: { repo: discoverRepo, tranco, ages },
    mcpToken: opts?.mcpToken,
    mcpCodes,
    allowedPorts: opts?.port !== undefined ? [opts.port] : undefined,
  });

  return { app, db, dataDir, uploadsDir, shops, backup, offers, policies, funnels, reviews, mcpCodes };
}
