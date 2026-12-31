import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { AR } from '../src/shared/i18n.ts';
import { BRAND_MASTERY_RULES, HELP, HELP_PAGES, type HelpId, type HelpText } from '../src/shared/help.ts';
import { BRAND_RULES_AR, HELP_AR, HELP_PAGE_AR, localizedHelp } from '../src/shared/help-ar.ts';
import { COMMANDS } from '../src/shared/command-palette.ts';
import { COMMANDS_AR, filterLocalizedCommands } from '../src/shared/command-palette-ar.ts';
import { CLAIM_RULES } from '../src/shared/claims.ts';
import { CLAIM_WHY_AR } from '../src/shared/claims-ar.ts';
import { MARKET_PROFILES } from '../src/shared/market-card.ts';
import {
  FACTORY_GATE_ITEMS,
  LEAN_FIVE_APPS,
  POST_PURCHASE_EMAILS,
  PRELAUNCH_TEST_STEPS,
  SOURCING_PRESETS,
} from '../src/shared/sourcing.ts';
import { QUADRANT_META } from '../src/shared/task-square.ts';
import {
  FACTORY_GATE_ITEMS_AR,
  LEAN_FIVE_APPS_AR,
  MARKET_PROFILES_AR,
  POST_PURCHASE_EMAILS_AR,
  PRELAUNCH_TEST_STEPS_AR,
  QUADRANT_META_AR,
  SOURCING_PRESETS_AR,
} from '../src/shared/playbook-ar.ts';

test('HELP and HELP_AR have 100% key, read-count, and tip parity', () => {
  const enIds = Object.keys(HELP) as HelpId[];
  const arIds = Object.keys(HELP_AR) as HelpId[];
  assert.deepEqual([...arIds].sort(), [...enIds].sort());

  for (const id of enIds) {
    const en: HelpText = HELP[id];
    const ar = HELP_AR[id];
    assert.ok(ar.title.trim().length > 0, `empty AR help title: ${id}`);
    assert.ok(ar.what.trim().length > 0, `empty AR help what: ${id}`);
    assert.equal(ar.read.length, en.read.length, `read[] length mismatch: ${id}`);
    for (const r of ar.read) assert.ok(r.trim().length > 0, `empty AR read item: ${id}`);
    assert.equal(Boolean(ar.tip), Boolean(en.tip), `tip parity mismatch: ${id}`);
    if (ar.tip) assert.ok(ar.tip.trim().length > 0, `empty AR tip: ${id}`);
  }

  for (const page of HELP_PAGES) {
    assert.ok(HELP_PAGE_AR[page]?.trim().length > 0, `missing HELP_PAGE_AR: ${page}`);
  }

  for (const rule of BRAND_MASTERY_RULES) {
    const ar = BRAND_RULES_AR[rule.id];
    assert.ok(ar, `missing BRAND_RULES_AR: ${rule.id}`);
    assert.ok(ar.step.trim() && ar.title.trim() && ar.rule.trim() && ar.actionLabel.trim(), rule.id);
  }

  assert.equal(localizedHelp('ask-claude', 'en').title, HELP['ask-claude'].title);
  assert.equal(localizedHelp('ask-claude', 'ar').title, HELP_AR['ask-claude'].title);
});

test('COMMANDS and COMMANDS_AR have 100% parity and support Arabic + English search', () => {
  const enIds = COMMANDS.map((c) => c.id).sort();
  const arIds = Object.keys(COMMANDS_AR).sort();
  assert.deepEqual(arIds, enIds);

  for (const id of enIds) {
    const ar = COMMANDS_AR[id]!;
    assert.ok(ar.title.trim().length > 0, `empty AR command title: ${id}`);
    assert.ok(ar.subtitle.trim().length > 0, `empty AR command subtitle: ${id}`);
  }

  assert.equal(filterLocalizedCommands('meta', [], 'en')[0]?.id, 'tools-ads-doctor');
  assert.ok(filterLocalizedCommands('فجوات', [], 'ar').some((c) => c.id === 'gaps'));
  assert.ok(filterLocalizedCommands('ROAS', [], 'ar').some((c) => c.id === 'tools-margins' || c.id === 'tools-ads-doctor'));
  assert.ok(filterLocalizedCommands('meta', [], 'ar').some((c) => c.id === 'tools-ads-doctor'));
  assert.equal(filterLocalizedCommands('gaps', [], 'ar').find((c) => c.id === 'gaps')?.title, 'فجوات السوق');
});

test('CLAIM_WHY_AR and Playbook Arabic catalogs have 100% parity', () => {
  const claimIds = CLAIM_RULES.map((r) => r.id).sort();
  assert.deepEqual(Object.keys(CLAIM_WHY_AR).sort(), claimIds);

  assert.deepEqual(Object.keys(MARKET_PROFILES_AR).sort(), Object.keys(MARKET_PROFILES).sort());
  assert.deepEqual(
    Object.keys(FACTORY_GATE_ITEMS_AR).sort(),
    FACTORY_GATE_ITEMS.map((i) => i.id).sort(),
  );
  assert.deepEqual(
    Object.keys(PRELAUNCH_TEST_STEPS_AR).sort(),
    PRELAUNCH_TEST_STEPS.map((i) => i.id).sort(),
  );
  assert.deepEqual(
    Object.keys(POST_PURCHASE_EMAILS_AR).sort(),
    POST_PURCHASE_EMAILS.map((i) => i.id).sort(),
  );
  assert.deepEqual(
    Object.keys(LEAN_FIVE_APPS_AR).sort(),
    LEAN_FIVE_APPS.map((i) => i.name).sort(),
  );
  assert.deepEqual(Object.keys(QUADRANT_META_AR).sort(), Object.keys(QUADRANT_META).sort());
  assert.deepEqual(
    Object.keys(SOURCING_PRESETS_AR).sort(),
    SOURCING_PRESETS.map((i) => i.id).sort(),
  );
});

test('every View, Panel, and Tab component in src/web uses useI18n', () => {
  const webDir = new URL('../src/web/', import.meta.url);
  const missing: string[] = [];
  for (const file of readdirSync(webDir)) {
    if (!/(View|Panel|Tab)\.tsx$/.test(file)) continue;
    const src = readFileSync(new URL(file, webDir), 'utf8');
    if (!src.includes('useI18n')) missing.push(file);
  }
  assert.deepEqual(missing, []);
});

test('Arabic strings never start with BrandPilot and keep global English terms intact', () => {
  const arStrings: string[] = [
    ...Object.values(AR),
    ...Object.values(HELP_AR).flatMap((h) => [h.title, h.what, ...h.read, ...(h.tip ? [h.tip] : [])]),
    ...Object.values(COMMANDS_AR).flatMap((c) => [c.title, c.subtitle, ...(c.badge ? [c.badge] : [])]),
    ...Object.values(BRAND_RULES_AR).flatMap((r) => [r.step, r.title, r.rule, r.actionLabel]),
    ...Object.values(CLAIM_WHY_AR),
  ];

  const badPrefixes = arStrings.filter((s) => /^BrandPilot\b/.test(s.trim()));
  assert.deepEqual(badPrefixes, [], 'Arabic strings must not start with BrandPilot');

  const joined = arStrings.join('\n');
  for (const term of ['ROAS', 'Claude', 'BrandPilot', 'Shopify', 'Meta', 'Google', 'Judge.me', 'Trustpilot']) {
    assert.ok(joined.includes(term), `expected global term kept in English: ${term}`);
  }
});
