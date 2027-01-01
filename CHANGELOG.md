# Changelog

## Unreleased

- Security and reliability hardening: upgraded `hono` (`^5.0.8`), `@hono/node-server` (`^2.2.0`), and `vite` (`^8.4.6`); added strict Content-Security-Policy with externalized `/theme-init.js`; pinned CORS/CSRF origin checks to allowed local ports; enforced `Content-Type: application/json`, 1 MiB body limits, and plain-object checks on JSON mutations; added upload path validation, upload sandbox headers, failed `/mcp` auth rate limiting, atomic backups with rollback, `BEGIN IMMEDIATE` transactions, linear-time HTML stripping, and clean shutdown on `SIGINT`/`SIGTERM`.
- Backend accuracy and honesty: respected bot-specific `User-agent: BrandPilot` rules in `robots.txt`; avoided caching unreachable robots responses; treated failed first policy/funnel reads as "not read" (with retry and no false Watch alerts); returned `null` instead of `0` when star breakdowns are absent or review growth windows are stale/disjoint; validated rank windows; scheduled same-day retries when RDAP bootstrap is offline; sanitized file paths across MCP error responses and kept hidden catalogs labeled `"not read"`.
- Frontend polish, safety, and speed: added a bilingual ErrorBoundary, strict URL/image protocol guards (`safeHttpUrl` / `safeImageUrl`), dialog focus traps, wrapping dot-chart legend, RTL GuidedTour keyboard support, lazy-loaded non-default routes, and stale-request guards on Saved and Discover.
- CI and showcase: enabled GitHub Actions concurrency cancellation for superseded runs and removed `innerHTML` usage from `docs/site/main.js` margin legend updates.
- Docs: refreshed `TRY-IT.md` with cross-platform `npm start`, Playbook, Arabic RTL, Settings / Connect AI (MCP), and GitHub Issues feedback link.

## 0.2.0 — 2026-11-16

- Trial packaging: `npm run pack-trial` builds a clean trial zip, `start.cmd` checks Node.js and installs parts automatically on first run or update, and `TRY-IT.md` walks new testers through getting started.
- Baseline app: shop reports, offers & policies card, watch, compare, trends, discover, saved swipe file, and daily backups.
