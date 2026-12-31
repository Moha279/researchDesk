export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface TourStop {
  step: number;
  id: string;
  badge: string;
  title: string;
  body: string;
  tip: string;
  desktopSelector: string;
  mobileSelector: string;
  ctaHref?: string;
  ctaLabel?: string;
}

export const TOUR_STOPS: readonly TourStop[] = [
  {
    step: 1,
    id: 'sequence-bar',
    badge: 'Stop 1 of 5 · Progress',
    title: 'Follow Steps 1 → 7 in Order',
    body: 'The Brand Playbook lists 7 steps in order. The number here shows how many steps you have done.',
    tip: 'Start with step 1, your country. Steps tick themselves as you save data.',
    desktopSelector: '.nav-playbook-row',
    mobileSelector: '.mobile-topbar [data-tour="mobile-playbook"]',
  },
  {
    step: 2,
    id: 'next-move',
    badge: 'Stop 2 of 5 · Next Step',
    title: 'Always See Your Next Step',
    body: 'This quiet line below search shows the first launch step that is still open and links straight to it.',
    tip: 'If you ever feel unsure what to do next, follow this link.',
    desktopSelector: '[data-tour="next-step"]',
    mobileSelector: '[data-tour="next-step"]',
  },
  {
    step: 3,
    id: 'help-icons',
    badge: 'Stop 3 of 5 · Help Icons',
    title: 'Click Any i Icon for Help',
    body: 'Every heading has an i icon that explains what the numbers mean, how to read them, and what to check first.',
    tip: 'Green = good, Amber = check closer, Red = fix before spending money on ads.',
    desktopSelector: '[data-tour="search-help"] .help-icon',
    mobileSelector: '[data-tour="search-help"] .help-icon',
  },
  {
    step: 4,
    id: 'quick-jump',
    badge: 'Stop 4 of 5 · Quick Jump',
    title: 'Jump Anywhere with Ctrl+K',
    body: 'Press Ctrl+K (or Cmd+K on Mac) anytime to search by tool name, step number (like "step 4"), calculator ("meta", "factory", "script"), or shop.',
    tip: 'Saves time clicking menus once you start running teardowns, margins, and ad diagnostics together.',
    desktopSelector: '.quick-jump-btn',
    mobileSelector: '.mobile-topbar [data-tour="mobile-jump"]',
  },
  {
    step: 5,
    id: 'brand-playbook',
    badge: 'Stop 5 of 5 · Start Here',
    title: 'Start Step 1 in Brand Playbook',
    body: 'Brand Playbook holds your country picker, 40/60 Sourcing Gate, Pre-Launch Test Order checklist, and Weekly Task Square.',
    tip: 'Your sidebar pill updates live from 0/7 to 7/7 as your brand moves toward launch.',
    desktopSelector: '.nav-playbook-row',
    mobileSelector: '.mobile-topbar [data-tour="mobile-playbook"]',
    ctaHref: '#/playbook',
    ctaLabel: 'Open Brand Playbook →',
  },
];

const SPOT_EDGE = 4;
const CARD_EDGE = 12;
const CARD_GAP = 12;

/** Clamps a guided tour index into [0, total - 1], defaulting to 0 on invalid or empty counts. */
export function clampTourIndex(index: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  if (!Number.isFinite(index) || index < 0) return 0;
  if (index >= total) return total - 1;
  return Math.trunc(index);
}

/** Selects the responsive DOM selector for the active viewport size. */
export function pickTourSelector(stop: TourStop, isNarrow: boolean): string {
  return isNarrow ? stop.mobileSelector : stop.desktopSelector;
}

/** Builds a padded spotlight rectangle clamped safely inside the current viewport. */
export function buildSpotlightRect(rect: Rect, view: Size, pad = 6): Rect {
  const safePad = Number.isFinite(pad) && pad >= 0 ? pad : 6;
  const rawLeft = rect.left - safePad;
  const rawTop = rect.top - safePad;
  const rawRight = rect.left + rect.width + safePad;
  const rawBottom = rect.top + rect.height + safePad;

  const left = Math.max(SPOT_EDGE, Math.min(rawLeft, Math.max(SPOT_EDGE, view.width - SPOT_EDGE)));
  const top = Math.max(SPOT_EDGE, Math.min(rawTop, Math.max(SPOT_EDGE, view.height - SPOT_EDGE)));
  const right = Math.min(Math.max(SPOT_EDGE, view.width - SPOT_EDGE), Math.max(left, rawRight));
  const bottom = Math.min(Math.max(SPOT_EDGE, view.height - SPOT_EDGE), Math.max(top, rawBottom));

  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.max(0, Math.round(right - left)),
    height: Math.max(0, Math.round(bottom - top)),
  };
}

/** Positions the guided tour dialog cleanly beside/above/below the spotlight without clipping. */
export function placeTourCard(
  target: Rect | null,
  view: Size,
  card: Size,
): { left: number; top: number } {
  const maxLeft = Math.max(CARD_EDGE, view.width - CARD_EDGE - card.width);
  const maxTop = Math.max(CARD_EDGE, view.height - CARD_EDGE - card.height);

  if (!target) {
    return {
      left: Math.round(Math.max(CARD_EDGE, Math.min((view.width - card.width) / 2, maxLeft))),
      top: Math.round(Math.max(CARD_EDGE, Math.min((view.height - card.height) / 2, maxTop))),
    };
  }

  const left = Math.max(CARD_EDGE, Math.min(target.left, maxLeft));
  let top = target.top + target.height + CARD_GAP;
  if (top + card.height > view.height - CARD_EDGE) {
    const above = target.top - CARD_GAP - card.height;
    top = above >= CARD_EDGE ? above : maxTop;
  }

  return {
    left: Math.round(left),
    top: Math.round(Math.max(CARD_EDGE, Math.min(top, maxTop))),
  };
}
