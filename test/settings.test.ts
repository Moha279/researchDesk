import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeTheme, resolveTheme, THEME_STORAGE_KEY } from '../src/shared/theme.ts';
import { hrefFor, parseHash } from '../src/web/route.ts';
import { filterCommands } from '../src/shared/command-palette.ts';
import { HELP, HELP_PAGES } from '../src/shared/help.ts';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('normalizeTheme and resolveTheme handle valid, unknown and null values safely', () => {
  assert.equal(THEME_STORAGE_KEY, 'research-desk:theme');
  assert.equal(normalizeTheme('system'), 'system');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme('purple'), 'system');
  assert.equal(normalizeTheme(null), 'system');
  assert.equal(normalizeTheme(undefined), 'system');
  assert.equal(normalizeTheme(123), 'system');

  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('light', false), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('dark', true), 'dark');
});

test('parseHash and hrefFor handle settings routes and fall back on unknown sections', () => {
  assert.deepEqual(parseHash('#/settings'), { view: 'settings' });
  assert.deepEqual(parseHash('#/settings/general'), { view: 'settings', section: 'general' });
  assert.deepEqual(parseHash('#/settings/ai'), { view: 'settings', section: 'ai' });
  assert.deepEqual(parseHash('#/settings/data'), { view: 'settings', section: 'data' });
  assert.deepEqual(parseHash('#/settings/niches'), { view: 'settings', section: 'niches' });
  assert.deepEqual(parseHash('#/settings/about'), { view: 'settings', section: 'about' });
  assert.deepEqual(parseHash('#/settings/nope'), { view: 'settings' });
  assert.deepEqual(parseHash('#/settings/toString'), { view: 'settings' });

  assert.equal(hrefFor({ view: 'settings' }), '#/settings');
  assert.equal(hrefFor({ view: 'settings', section: 'general' }), '#/settings/general');
  assert.equal(hrefFor({ view: 'settings', section: 'ai' }), '#/settings/ai');
  assert.equal(hrefFor({ view: 'settings', section: 'data' }), '#/settings/data');
  assert.equal(hrefFor({ view: 'settings', section: 'niches' }), '#/settings/niches');
});

test('styles.css uses data-theme instead of prefers-color-scheme and index.html loads /theme-init.js before main.tsx', () => {
  const css = read('../src/web/styles.css');
  const html = read('../src/web/index.html');
  const boot = read('../src/web/public/theme-init.js');

  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.match(css, /:root\[data-theme='dark'\]/);
  assert.match(css, /:where\(:root\[data-theme='dark'\]\)/);

  const scriptPos = html.indexOf('/theme-init.js');
  const mainPos = html.indexOf('main.tsx');
  assert.ok(scriptPos >= 0, 'index.html should load /theme-init.js');
  assert.ok(mainPos >= 0, 'index.html should load main.tsx');
  assert.ok(scriptPos < mainPos, 'index.html should load /theme-init.js before main.tsx');
  assert.ok(boot.includes('dataset.theme'), 'theme-init.js should set dataset.theme');
  assert.ok(boot.includes(THEME_STORAGE_KEY), 'theme-init.js should read THEME_STORAGE_KEY');
  assert.match(boot, /try\s*\{/, 'theme-init.js should guard storage with try/catch');
});

test('LangToggle moves from Sidebar and App into SettingsView, and SettingsView renders General, Data and Niches', () => {
  const sidebar = read('../src/web/Sidebar.tsx');
  const app = read('../src/web/App.tsx');
  const settings = read('../src/web/SettingsView.tsx');
  const main = read('../src/web/main.tsx');

  assert.doesNotMatch(sidebar, /LangToggle/);
  assert.doesNotMatch(app, /LangToggle/);
  assert.match(settings, /<LangToggle\b/);
  assert.match(main, /ThemeProvider/);

  assert.match(settings, /id="settings-general"/);
  assert.match(settings, /id="settings-ai"/);
  assert.match(settings, /id="settings-data"/);
  assert.match(settings, /id="settings-niches"/);
  assert.match(settings, /aria-pressed/);
  assert.doesNotMatch(sidebar, /manageNiches/);
  assert.match(sidebar, /nav\.settings/);
});

test('command palette finds settings sections for language, dark, theme and backup', () => {
  assert.ok(filterCommands('language').some((c) => c.href === '#/settings/general'));
  assert.ok(filterCommands('dark').some((c) => c.href === '#/settings/general'));
  assert.ok(filterCommands('theme').some((c) => c.href === '#/settings/general'));
  assert.ok(filterCommands('backup').some((c) => c.href === '#/settings/data'));
  assert.ok(filterCommands('settings').some((c) => c.href === '#/settings'));
});

test('About explains the tool in Settings and the command palette finds it', () => {
  const settings = read('../src/web/SettingsView.tsx');
  assert.match(settings, /id="settings-about"/);
  assert.match(settings, /help="about"/);
  assert.equal(hrefFor({ view: 'settings', section: 'about' }), '#/settings/about');
  assert.ok(filterCommands('about').some((c) => c.href === '#/settings/about'));
});

test('Settings help entries exist and backup help no longer tells the user to hover for the folder', () => {
  assert.ok(HELP_PAGES.includes('Settings'));
  assert.equal(HELP['settings'].title, 'Settings');
  assert.ok('settings-general' in HELP);
  assert.doesNotMatch(HELP['backup'].read.join(' '), /hover/i);
});

test('ConnectAi starts closed unless opened via #/settings/ai, and Back up now is a normal button', () => {
  const settings = read('../src/web/SettingsView.tsx');
  const ai = read('../src/web/ConnectAi.tsx');
  const backup = read('../src/web/BackupStatus.tsx');

  assert.match(settings, /<ConnectAi initialOpen=\{section === 'ai'\} \/>/);
  assert.match(ai, /useState\(initialOpen\)/);
  assert.match(ai, /ai\.intro/);
  assert.match(ai, /ai\.openBtn/);
  assert.match(ai, /nameInputRef\.current\?\.focus/);
  assert.doesNotMatch(backup, /className="btn primary"/);
});
