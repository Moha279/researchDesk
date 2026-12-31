import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpotlightRect,
  clampTourIndex,
  pickTourSelector,
  placeTourCard,
  TOUR_STOPS,
} from '../src/shared/guided-tour.ts';
import { hrefFor, parseHash } from '../src/web/route.ts';

test('TOUR_STOPS defines 5 complete stops with unique ids and valid CTA routes', () => {
  assert.equal(TOUR_STOPS.length, 5);
  const seen = new Set<string>();
  TOUR_STOPS.forEach((stop, idx) => {
    assert.equal(stop.step, idx + 1);
    assert.ok(stop.id.trim());
    assert.ok(!seen.has(stop.id), `duplicate stop id: ${stop.id}`);
    seen.add(stop.id);
    assert.ok(stop.badge.trim());
    assert.ok(stop.title.trim());
    assert.ok(stop.body.trim());
    assert.ok(stop.tip.trim());
    assert.ok(stop.desktopSelector.trim());
    assert.ok(stop.mobileSelector.trim());
    if (stop.ctaHref) {
      assert.ok(stop.ctaLabel?.trim());
      assert.equal(hrefFor(parseHash(stop.ctaHref)), stop.ctaHref);
    }
  });
});

test('clampTourIndex clamps negative, in-range, out-of-range, and empty totals', () => {
  assert.equal(clampTourIndex(-3, 5), 0);
  assert.equal(clampTourIndex(2, 5), 2);
  assert.equal(clampTourIndex(9, 5), 4);
  assert.equal(clampTourIndex(3, 0), 0);
  assert.equal(clampTourIndex(Number.NaN, 5), 0);
});

test('pickTourSelector chooses desktop vs mobile selector cleanly', () => {
  const stop = TOUR_STOPS[3]!;
  assert.equal(pickTourSelector(stop, false), stop.desktopSelector);
  assert.equal(pickTourSelector(stop, true), stop.mobileSelector);
});

test('buildSpotlightRect adds padding and clamps inside viewport edges', () => {
  const spot = buildSpotlightRect(
    { left: 2, top: 2, width: 400, height: 120 },
    { width: 390, height: 844 },
    6,
  );
  assert.equal(spot.left, 4);
  assert.equal(spot.top, 4);
  assert.ok(spot.left + spot.width <= 386);
  assert.ok(spot.top + spot.height <= 840);
});

test('placeTourCard centers missing targets, flips near bottom, and clamps on mobile', () => {
  const viewDesktop = { width: 1440, height: 900 };
  const card = { width: 340, height: 220 };

  const centered = placeTourCard(null, viewDesktop, card);
  assert.equal(centered.left, 550);
  assert.equal(centered.top, 340);

  const belowTop = placeTourCard({ left: 280, top: 24, width: 900, height: 80 }, viewDesktop, card);
  assert.equal(belowTop.top, 116);
  assert.ok(belowTop.left >= 12 && belowTop.left + card.width <= viewDesktop.width - 12);

  const flippedUp = placeTourCard({ left: 280, top: 760, width: 600, height: 80 }, viewDesktop, card);
  assert.equal(flippedUp.top, 760 - 12 - card.height);

  const viewMobile = { width: 390, height: 844 };
  const tallTarget = { left: 10, top: 60, width: 370, height: 760 };
  const mobilePos = placeTourCard(tallTarget, viewMobile, { width: 360, height: 240 });
  assert.ok(mobilePos.left >= 12 && mobilePos.left + 360 <= viewMobile.width - 12);
  assert.ok(mobilePos.top >= 12 && mobilePos.top + 240 <= viewMobile.height - 12);
});
