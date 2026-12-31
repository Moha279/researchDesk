import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HELP } from '../src/shared/help.ts';

const web = (name: string) => readFileSync(new URL(`../src/web/${name}`, import.meta.url), 'utf8');
const styles = () => readFileSync(new URL('../src/web/styles.css', import.meta.url), 'utf8');

test('Discover shows a short list with one shared row layout', () => {
  const src = web('DiscoverView.tsx');
  assert.doesNotMatch(src, /InfoTip/);
  assert.match(src, /discover-controls/);
  assert.match(src, /PageTabs/);
  assert.match(src, /MoreMenu/);
  assert.match(src, /const discoverPageSize = \(\) => \(typeof window !== 'undefined' && window\.matchMedia\('\(max-width: 700px\)'\)\.matches \? 8 : 15\)/);
  assert.match(src, /const \[visibleCount, setVisibleCount\] = useState\(discoverPageSize\)/);
  assert.match(src, /Mid-size first/);
  assert.match(src, /Sort by/);
  assert.match(src, /show: 'all', order: 'mid'/);
  assert.match(src, /label=\{bi\('Edit lists',/);
  assert.match(src, /Find stores in your niche\. These sites have one of your words in their name, but not every site is a store: open the report to check\./);
  assert.match(src, /Small new stores may not be in it yet\./);
  assert.match(src, /<input autoFocus maxLength=\{60\} value=\{draft\.name\}/, 'the list form takes the focus, which closes the Edit lists menu');
  assert.match(src, /<span>\{bi\('Website',/);
  assert.match(src, /lower number = more visitors/);
  assert.match(src, /discover-list-head/);
  assert.ok(src.indexOf('discover-card-found') > src.indexOf('discover-card-age'), 'a varied Found date occupies its own grid column after Age');
  assert.match(src, /discover-card/);
  assert.match(src, /className="btn small" onClick=\{\(\) => \(r\.hasReport/);
  assert.match(src, /Open report/);
  assert.doesNotMatch(src, /discover-table/);
  const api = web('api.ts');
  assert.ok(api.indexOf("new URLSearchParams({ show: filter.show, offset: String(filter.offset) })") < api.indexOf("params.set('market'"));
  assert.ok(api.indexOf("params.set('market'") < api.indexOf("params.set('maxRank'"));
  assert.ok(api.indexOf("params.set('maxRank'") < api.indexOf("params.set('order'"));
  assert.ok(api.indexOf("params.set('order'") < api.indexOf("params.set('visit'"));
});

test('My shops has remembered columns and a compact filter menu', () => {
  const src = web('LibraryView.tsx');
  assert.doesNotMatch(src, /InfoTip/);
  assert.match(src, /MoreMenu/);
  assert.match(src, /useShowAll/);
  assert.match(src, /Filters/);
  assert.match(src, /More columns/);
  assert.match(src, /shop-filter-row filter-controls-row/);
  assert.match(src, /shops-columns/);
  assert.doesNotMatch(src, /✓ Tracked only/);
  assert.doesNotMatch(src, /pulse-strip/);
});

test('Gaps shows the demand reading once and keeps map labels short', () => {
  const src = web('GapsView.tsx');
  assert.doesNotMatch(src, /InfoTip/);
  assert.equal((src.match(/Check search volume and ads\./g) ?? []).length, 1);
  assert.doesNotMatch(src, /demand-note/);
  assert.match(src, /Fair price · high trust/);
  assert.match(src, /bi\('Premium',/);
  assert.match(src, /bi\('Budget',/);
  assert.match(src, /High price · low trust/);
  assert.match(src, /openFormsForDisplay\(c\.forms\)/, 'unknown product forms must not be shown as open opportunities');
  assert.match(src, /<summary>\{bi\('See details',/);
  assert.ok(src.indexOf('Main products ({result.heroes.length})') < src.indexOf("bi('See details'"), 'the store table stays visible before the details disclosure');
  assert.match(src, /Add stores/);
  assert.match(src, /thinNote\(result\.heroes\.length\)/);
  assert.match(src, /scrollIntoView\(\{ block: 'nearest' \}\)/);
  assert.match(src, /nicheList\.length > 1/);
  assert.match(src, /className="compact-select" value=\{saved\.niche\}/);
  assert.match(web('../shared/help.ts'), /a score from verified reviews, offers and momentum/);
  assert.match(src, /score-tier-pill/);
  assert.match(src, /<a className="link-button" href=\{hrefFor\(\{ view: 'shop', domain: h\.domain \}\)\}>/);
});

test('Offer Lab uses shared Advanced disclosure and one rounded margin reading', () => {
  const src = web('OfferLabPanel.tsx');
  assert.match(src, /import \{ Advanced \}/);
  assert.doesNotMatch(src, /InfoTip/);
  assert.match(src, /<Advanced/);
  assert.match(src, /legend-dot profit" \/>\{r\.marginPercent\}%/);
  assert.match(src, /const displayFeeShare = Math\.max\(0, 100 - sim\.cogsShare - r\.marginPercent\)/);
  assert.equal((src.match(/Left for ads and profit/g) ?? []).length, 1);
});

test('long research lists use the shared ShowAll control', () => {
  for (const name of ['PriceMapView.tsx', 'InsideView.tsx', 'CompareView.tsx', 'TrendsView.tsx', 'WatchView.tsx']) {
    assert.match(web(name), /useShowAll/ , name);
  }
});

test('target research pages do not use the old exclamation coach tips', () => {
  for (const name of ['DiscoverView.tsx', 'LibraryView.tsx', 'GapsView.tsx', 'PriceMapView.tsx', 'InsideView.tsx', 'CompareView.tsx', 'TrendsView.tsx', 'DemandPanel.tsx', 'WatchView.tsx', 'ProductToolsView.tsx', 'OfferLabPanel.tsx']) {
    assert.doesNotMatch(web(name), /InfoTip/, name);
  }
});

test('simplified research styles keep Discover cards and Gaps spacing readable', () => {
  const src = styles();
  assert.match(src, /\.discover-cards/);
  assert.match(src, /\.discover-card/);
  assert.match(src, /\.gap-cards > \.panel:last-child/);
  assert.match(src, /\.filter-controls-row :is\(\.menu > \.btn, \.compact-select\)/);
  assert.match(src, /\.library-table td\s*\{[^}]*vertical-align: middle/s);
  assert.match(src, /\.library-table \.library-age \{ padding-inline-start: var\(--space-6\); \}/);
  assert.match(src, /\.shop-list li \+ li\s*\{[^}]*border-top: 1px solid var\(--border\)/s);
  assert.match(src, /\.shop-row-main \{[^}]*flex: 0 1 320px/);
});

test('Discover actions look like buttons and Plan prices names each share', () => {
  assert.doesNotMatch(styles(), /\.discover-card-actions > \.btn\.ghost\.small \{[^}]*border-color: transparent/);
  const src = web('OfferLabPanel.tsx');
  assert.match(src, /marginBand === 'target' \? bi\('Good', 'جيد'\) : bi\('Fair', 'مقبول'\)/);
  assert.match(src, /65% or more is Good, 50–64% is Fair, under 50% is Too low/);
  assert.match(HELP['offer-lab'].read.join(' '), /65% or more is Good, 50–64% is Fair, under 50% is Too low/);
});
