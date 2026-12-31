import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { HELP } from '../src/shared/help.ts';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('index.html uses BrandPilot title and hang-tag SVG favicon', () => {
  const html = read('../src/web/index.html');
  assert.match(html, /<title>BrandPilot<\/title>/);
  assert.doesNotMatch(html, /Research Desk/);
  assert.match(html, /rel="icon" href="data:image\/svg\+xml,/);
  assert.match(html, /%23111111/i);
  assert.match(html, /%2310b981/i);
  assert.doesNotMatch(html, /%232f6f5e/i);
});

test('BrandMark component defines theme-adaptive hang-tag, emerald dot and arrow SVG', () => {
  const markPath = new URL('../src/web/BrandMark.tsx', import.meta.url);
  assert.ok(existsSync(markPath), 'src/web/BrandMark.tsx should exist');
  const mark = read('../src/web/BrandMark.tsx');
  assert.match(mark, /aria-hidden="true"/);
  assert.match(mark, /fill="currentColor"/);
  assert.match(mark, /#10b981/i);
});

test('the logo and name link to the start page in the sidebar, narrow top bar and collapsed bar', () => {
  assert.match(read('../src/web/Sidebar.tsx'), /<a\s[^>]*className="brand-lockup"[^>]*href="#\/search"/);
  const app = read('../src/web/App.tsx');
  assert.match(app, /<a className="mobile-brand" href="#\/search"/);
  assert.match(app, /<a className="sidebar-reopen-brand" href="#\/search"/);
});

test('sidebar and narrow topbar render BrandMark and BrandPilot', () => {
  const sidebar = read('../src/web/Sidebar.tsx');
  const app = read('../src/web/App.tsx');
  assert.match(sidebar, /<BrandMark\b/);
  assert.match(sidebar, /BrandPilot/);
  assert.doesNotMatch(sidebar, /Research Desk/);
  assert.match(app, /<BrandMark\b/);
  assert.match(app, /BrandPilot/);
  assert.doesNotMatch(app, /Research Desk/);
});

test('visible UI, help and startup copy use BrandPilot without Research Desk', () => {
  assert.match(HELP['backup'].what, /BrandPilot/);
  assert.doesNotMatch(HELP['backup'].what, /Research Desk/);

  const webDir = new URL('../src/web/', import.meta.url);
  const stray: string[] = [];
  for (const file of readdirSync(webDir)) {
    if (!/\.(ts|tsx|html)$/.test(file)) continue;
    const text = readFileSync(new URL(file, webDir), 'utf8');
    text.split(/\r?\n/).forEach((line, idx) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (/Research Desk/.test(line)) stray.push(`src/web/${file}:${idx + 1}`);
    });
  }
  assert.deepEqual(stray, [], 'found visible "Research Desk" string in src/web');

  const mainTs = read('../src/server/main.ts');
  const runtimeTs = read('../src/server/runtime.ts');
  assert.match(mainTs, /BrandPilot is running/);
  assert.match(runtimeTs, /Research Desk backups/, 'existing backup folder path must stay intact');

  const backupTs = read('../src/server/backup.ts');
  assert.match(backupTs, /restore BrandPilot from a backup/);
  assert.doesNotMatch(backupTs, /Research Desk/);
});

test('sidebar removes subtitle and uses daily items, collapsible More tools and Folders', () => {
  const sidebar = read('../src/web/Sidebar.tsx');
  assert.doesNotMatch(sidebar, /Local e-commerce intelligence/);
  assert.match(sidebar, /nav\.playbook/);
  assert.match(sidebar, /nav\.moreTools/);
  assert.match(sidebar, /showMoreTools/);
  assert.match(sidebar, /showFolders/);
});

test('Search page fills desktop width without 980px cap', () => {
  const css = read('../src/web/styles.css');
  assert.doesNotMatch(css, /\.search-page\s*\{\s*max-width:\s*980px/);
});

test('the 7-step progress bar shows only on the Playbook', () => {
  const web = new URL('../src/web/', import.meta.url);
  const users = readdirSync(web).filter((f) => f.endsWith('View.tsx') && readFileSync(new URL(f, web), 'utf8').includes('<StepTrail'));
  assert.deepEqual(users, ['PlaybookView.tsx']);
});

test('Playbook, StepTrail, Search and Guide support collapsible steps and highlighted How it works', () => {
  const playbook = read('../src/web/PlaybookView.tsx');
  const roadmapTab = read('../src/web/PlaybookRoadmapTab.tsx');
  assert.match(roadmapTab, /market-questions/);
  assert.match(playbook, /openStages/);

  const trail = read('../src/web/StepTrail.tsx');
  assert.match(trail, /trail\.doneCount/);
  assert.match(playbook, /<StepTrail /);

  const search = read('../src/web/SearchView.tsx');
  assert.match(search, /next-move-line/);
  assert.match(search, /data-tour="next-step"/);

  const guide = read('../src/web/GuideView.tsx');
  assert.match(guide, /guide-quickstart/);
  assert.match(guide, /guide-step-badge/);
});

test('desktop sidebar supports collapsing to 0px with a persisted reopen control', () => {
  const app = read('../src/web/App.tsx');
  const sidebar = read('../src/web/Sidebar.tsx');
  const css = read('../src/web/styles.css');
  assert.match(app, /research-desk:sidebar-collapsed/);
  assert.match(app, /sidebar-collapsed/);
  assert.match(app, /sidebar-reopen-bar/);
  assert.match(sidebar, /onToggleDesktopCollapse/);
  assert.match(sidebar, /sidebar\.hide/);
  assert.match(css, /\.layout\.sidebar-collapsed/);
  assert.match(css, /grid-template-columns:\s*0\s+1fr/);
});

test('Playbook preserves tab drafts, sets plain copy labels, wires keyboard tabs, and syncs ConnectAi default name', () => {
  const playbook = read('../src/web/PlaybookView.tsx');
  const sourcing = read('../src/web/PlaybookSourcingTab.tsx');
  const launch = read('../src/web/PlaybookLaunchTab.tsx');
  const pageTabs = read('../src/web/PageTabs.tsx');
  const connectAi = read('../src/web/ConnectAi.tsx');

  for (const name of ['msgCtx', 'utmCtx', 'newTask', 'showFactoryGate', 'showEntryPath', 'showGates']) {
    assert.match(playbook, new RegExp(`\\b${name}\\b`), `PlaybookView should own ${name}`);
  }
  assert.match(playbook, /id="playbook"/);
  assert.match(playbook, /role="tabpanel"/);

  for (const label of ['1. Copy price request', '2. Copy factory questions', '3. Copy sample request', '4. Copy payment terms']) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(sourcing, new RegExp(`label=(?:"${escaped}"|\\{bi\\('${escaped}',\\s*'[^']+'\\)\\})[^>]*doneLabel=(?:"Copied"|\\{bi\\('Copied',\\s*'[^']+'\\)\\})`), label);
  }
  assert.match(launch, /label=(?:"Copy link"|\{bi\('Copy link',\s*'[^']+'\)\})[^>]*doneLabel=(?:"Copied"|\{bi\('Copied',\s*'[^']+'\)\})/);

  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
    assert.match(pageTabs, new RegExp(`'${key}'`), `PageTabs should handle ${key}`);
  }
  assert.match(connectAi, /prevDefaultNameRef/);
  assert.match(connectAi, /\[lang,\s*t\]/);
});
