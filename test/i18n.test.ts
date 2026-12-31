import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AR,
  dirForLang,
  EN,
  formatProductsCount,
  formatRelativeTime,
  formatShopsCount,
  LANG_STORAGE_KEY,
  normalizeLang,
  translate,
  type TranslationKey,
} from '../src/shared/i18n.ts';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('normalizeLang and dirForLang map en/ar safely', () => {
  assert.equal(normalizeLang('ar'), 'ar');
  assert.equal(normalizeLang('ar-SA'), 'ar');
  assert.equal(normalizeLang('AR'), 'ar');
  assert.equal(normalizeLang('en'), 'en');
  assert.equal(normalizeLang('fr'), 'en');
  assert.equal(normalizeLang(null), 'en');
  assert.equal(dirForLang('ar'), 'rtl');
  assert.equal(dirForLang('en'), 'ltr');
  assert.equal(LANG_STORAGE_KEY, 'research-desk:lang');
});

test('EN and AR dictionaries have 100% key and placeholder parity', () => {
  const enKeys = Object.keys(EN) as TranslationKey[];
  const arKeys = Object.keys(AR) as TranslationKey[];
  assert.ok(enKeys.length >= 60, `expected at least 60 keys, got ${enKeys.length}`);
  assert.deepEqual([...arKeys].sort(), [...enKeys].sort());

  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of enKeys) {
    assert.ok(EN[key].trim().length > 0, `empty EN key: ${key}`);
    assert.ok(AR[key].trim().length > 0, `empty AR key: ${key}`);
    assert.deepEqual(placeholders(AR[key]), placeholders(EN[key]), `placeholder mismatch for ${key}`);
  }
});

test('translate interpolates placeholders for both languages', () => {
  assert.equal(translate('en', 'trail.doneCount', { done: 2, total: 7 }), '2 of 7 steps done');
  assert.match(translate('ar', 'trail.doneCount', { done: 2, total: 7 }), /2.*7/);
  assert.equal(translate('en', 'nav.search'), 'Search');
  assert.notEqual(translate('ar', 'nav.search'), 'Search');
});

test('Main, SettingsView and CSS wire I18nProvider, LangToggle and RTL styles', () => {
  const main = read('../src/web/main.tsx');
  const app = read('../src/web/App.tsx');
  const sidebar = read('../src/web/Sidebar.tsx');
  const settings = read('../src/web/SettingsView.tsx');
  const css = read('../src/web/styles.css');
  assert.match(main, /I18nProvider/);
  assert.match(settings, /LangToggle/);
  assert.doesNotMatch(app, /LangToggle/);
  assert.doesNotMatch(sidebar, /LangToggle/);
  assert.match(css, /\[dir=['"]rtl['"]\]/);
});

test('formatRelativeTime uses proper Arabic plurals and English phrasing', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();

  assert.equal(formatRelativeTime(ago(0), 'en', now), 'just now');
  assert.equal(formatRelativeTime(ago(0), 'ar', now), 'الآن');

  assert.equal(formatRelativeTime(ago(60), 'en', now), '1 minute ago');
  assert.equal(formatRelativeTime(ago(60), 'ar', now), 'منذ دقيقة');

  assert.equal(formatRelativeTime(ago(2 * 60), 'ar', now), 'منذ دقيقتين');
  assert.equal(formatRelativeTime(ago(5 * 60), 'ar', now), 'منذ 5 دقائق');
  assert.equal(formatRelativeTime(ago(33 * 60), 'en', now), '33 minutes ago');
  assert.equal(formatRelativeTime(ago(33 * 60), 'ar', now), 'منذ 33 دقيقة');

  assert.equal(formatRelativeTime(ago(2 * 3600), 'ar', now), 'منذ ساعتين');
  assert.equal(formatRelativeTime(ago(19 * 3600), 'ar', now), 'منذ 19 ساعة');
  assert.equal(formatRelativeTime(ago(3 * 86400), 'ar', now), 'منذ 3 أيام');
  assert.equal(formatRelativeTime(ago(12 * 86400), 'ar', now), 'منذ 12 يومًا');
});

test('formatProductsCount and formatShopsCount apply Arabic plural rules', () => {
  assert.equal(formatProductsCount(1, 'en'), '1 product');
  assert.equal(formatProductsCount(64, 'en'), '64 products');
  assert.equal(formatProductsCount(1, 'ar'), 'منتج واحد');
  assert.equal(formatProductsCount(2, 'ar'), 'منتجان');
  assert.equal(formatProductsCount(9, 'ar'), '9 منتجات');
  assert.equal(formatProductsCount(64, 'ar'), '64 منتجًا');
  assert.equal(formatProductsCount(100, 'ar'), '100 منتج');

  assert.equal(formatShopsCount(1, 'ar'), 'متجر واحد');
  assert.equal(formatShopsCount(2, 'ar'), 'متجران');
  assert.equal(formatShopsCount(3, 'ar'), '3 متاجر');
  assert.equal(formatShopsCount(15, 'ar'), '15 متجرًا');
});
