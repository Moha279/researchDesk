import { findClaims } from '../shared/claims.ts';
import { claimDisclaimer, claimLevelLabel, claimWhy } from '../shared/claims-ar.ts';
import { useI18n } from './i18n.tsx';
import { useNiches } from './niches-context.tsx';

/** Small red/amber flags for risky claims in a piece of text. Hover shows why. `health: false` skips health checks. */
export function ClaimFlags({ text, health = true }: { text: string; health?: boolean }) {
  const { lang } = useI18n();
  useNiches(); // re-render when a niche's health checks are switched
  const hits = findClaims(text, { health });
  if (hits.length === 0) return null;
  return (
    <span className="claim-flags">
      {hits.map((h) => (
        <span
          key={h.rule.id}
          className={`claim ${h.rule.level}`}
          title={`${claimLevelLabel(h.rule.level, lang)}: “${h.match}”. ${claimWhy(h.rule, lang)} ${claimDisclaimer(lang)}`}
        >
          {h.rule.level === 'red' ? '⚠' : '!'} {lang === 'ar' ? <bdi dir="ltr">{h.match}</bdi> : h.match}
        </span>
      ))}
    </span>
  );
}
