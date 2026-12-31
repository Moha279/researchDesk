const GAP = 6;
const EDGE = 8;

/** Where a help card goes: under the icon, moved left near the right edge, flipped up near the bottom. */
export function placeCard(
  icon: { left: number; top: number; right: number; bottom: number },
  view: { width: number; height: number },
  card: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(icon.left, view.width - EDGE - card.width));
  let top = icon.bottom + GAP;
  if (top + card.height > view.height - EDGE) top = Math.max(EDGE, icon.top - GAP - card.height);
  return { left, top };
}
