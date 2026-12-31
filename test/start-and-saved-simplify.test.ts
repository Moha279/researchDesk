import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOUR_STOPS } from '../src/shared/guided-tour.ts';
import { isWideAvatarLogo } from '../src/shared/shop.ts';

const web = (name: string) => readFileSync(new URL(`../src/web/${name}`, import.meta.url), 'utf8');

test('isWideAvatarLogo rejects wide banners and invalid dimensions, keeps square logos', () => {
  assert.equal(isWideAvatarLogo(1200, 628), true);
  assert.equal(isWideAvatarLogo(300, 100), true);
  assert.equal(isWideAvatarLogo(100, 300), true);
  assert.equal(isWideAvatarLogo(0, 100), true);
  assert.equal(isWideAvatarLogo(Number.NaN, 100), true);
  assert.equal(isWideAvatarLogo(200, 200), false);
  assert.equal(isWideAvatarLogo(150, 100), false);
});

test('target pages remove InfoTip coach tips and dead section-kicker spans', () => {
  const pages = [
    'SearchView.tsx',
    'Sidebar.tsx',
    'App.tsx',
    'SavedView.tsx',
    'ItemCard.tsx',
    'CustomerWordsView.tsx',
    'TeardownView.tsx',
    'GuideView.tsx',
    'GuidedTour.tsx',
    'CommandPalette.tsx',
  ];
  for (const name of pages) {
    const src = web(name);
    assert.doesNotMatch(src, /InfoTip/, `${name} should not use InfoTip`);
    assert.doesNotMatch(src, /section-kicker/, `${name} should not contain dead section-kicker`);
  }
});

test('store names on Search look like links, as on My shops and Gaps', () => {
  assert.match(web('SearchView.tsx'), /<strong className="link-button"><bdi>\{s\.name\}<\/bdi><\/strong>/);
  assert.match(web('styles.css'), /\.shop-row-main \.link-button \{\s*justify-self: start;/, 'in Arabic the name stays next to its website');
});

test('Search puts search box first with a quiet next-step line and no duplicate shortcuts or KPI boxes', () => {
  const src = web('SearchView.tsx');
  assert.ok(src.indexOf('search-hero-card') < src.indexOf('next-move-line'));
  assert.doesNotMatch(src, /workflow-cards/);
  assert.doesNotMatch(src, /pulse-strip/);
  assert.match(src, /disabled=\{busy\}/);
  assert.match(src, /isWideAvatarLogo/);
  assert.match(src, /useShowAll/);
});

test('guided tour selectors match live targets in SearchView, Sidebar and App', () => {
  const combined = web('SearchView.tsx') + '\n' + web('Sidebar.tsx') + '\n' + web('App.tsx');
  for (const stop of TOUR_STOPS) {
    for (const sel of [stop.desktopSelector, stop.mobileSelector]) {
      const tourAttr = sel.match(/\[data-tour="([^"]+)"\]/);
      if (tourAttr) {
        assert.match(combined, new RegExp(`data-tour="${tourAttr[1]}"`), `missing ${sel}`);
      } else if (sel.includes('.nav-playbook-row')) {
        assert.match(combined, /nav-playbook-row/);
      } else if (sel.includes('.quick-jump-btn')) {
        assert.match(combined, /quick-jump-btn/);
      }
    }
  }
});

test('CustomerWords uses plain tab names, hides FAIL on blank profile, and puts optional fields under Advanced', () => {
  const src = web('CustomerWordsView.tsx');
  assert.doesNotMatch(src, /Strategy Dossier &amp; Avatars/);
  assert.match(src, /<Advanced defaults=/);
  assert.match(src, /!dossierIsBlank/);
  assert.match(src, /useShowAll/);
});

test('Saved puts items before 12-ad plan and collapses secondary filters into MoreMenu', () => {
  const src = web('SavedView.tsx');
  assert.ok(src.indexOf('saved-items-section') < src.indexOf('saved-matrix-panel'));
  assert.match(src, /<MoreMenu label=\{extraFilterCount/);
  assert.match(src, /useShowAll/);
});

test('Teardown puts 3 weakest points before 9-block grid and groups secondary actions in MoreMenu', () => {
  const src = web('TeardownView.tsx');
  assert.ok(src.indexOf('3 weakest points to beat') < src.indexOf('pdp-nine-grid'));
  assert.match(src, /<MoreMenu label=\{bi\('More',/);
  assert.match(src, /useShowAll/);
});
