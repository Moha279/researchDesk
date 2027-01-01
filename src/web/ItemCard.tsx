import { formatPrice } from './format.ts';
import { safeImageUrl } from './url.ts';
import { ClaimFlags } from './ClaimFlags.tsx';
import { useI18n } from './i18n.tsx';
import { itemClaimText } from '../shared/claims.ts';
import { AWARENESS_LABELS, inspectHookLine, isColdAwareness } from '../shared/creative-matrix.ts';
import { QUOTE_SOURCE_LABELS, type AdAwareness, type AdFormat, type Item, type QuoteSource } from '../shared/types.ts';
import { NicheBadge } from './NicheSelect.tsx';
import { nicheHealthChecks } from '../shared/niche-registry.ts';
import { VOICE_LABELS, type VoiceKind } from '../shared/voice.ts';

const TYPE_LABELS = { ad: 'Ad', shop: 'Shop', product: 'Product', quote: 'Quote' } as const;
const TYPE_LABELS_AR = { ad: 'إعلان', shop: 'متجر', product: 'منتج', quote: 'اقتباس' } as const;
const PLATFORM_LABELS = { meta: 'Meta', tiktok: 'TikTok', other: 'Other' } as const;
const PLATFORM_LABELS_AR = { meta: 'Meta', tiktok: 'TikTok', other: 'أخرى' } as const;
const FORMAT_LABELS_AR: Record<AdFormat, string> = {
  image: 'صورة',
  video: 'فيديو',
  carousel: 'كاروسيل',
};
const QUOTE_SOURCE_LABELS_AR: Record<QuoteSource, string> = {
  youtube: 'YouTube',
  amazon: 'Amazon',
  store: 'مراجعات المتجر',
  reddit: 'Reddit',
  email: 'بريد إلكتروني',
  other: 'أخرى',
};
const VOICE_LABELS_AR: Record<VoiceKind, string> = {
  desire: 'رغبة',
  pain: 'ألم',
  objection: 'اعتراض',
  result: 'نتيجة',
};
const AWARENESS_LABELS_AR: Record<AdAwareness, string> = {
  unaware: 'غير واعٍ (10%)',
  problem: 'واعٍ بالمشكلة (60%)',
  solution: 'واعٍ بالحل (30%)',
  product: 'واعٍ بالمنتج (إعادة استهداف)',
  most: 'الأكثر وعيًا (دافئ/عرض)',
};

export function ItemCard({ item, productKeyword = '', onOpen }: { item: Item; productKeyword?: string; onOpen: () => void }) {
  const { lang, bi } = useI18n();
  const typeLabel = lang === 'ar' ? TYPE_LABELS_AR[item.type] : TYPE_LABELS[item.type];
  const platformLabels = lang === 'ar' ? PLATFORM_LABELS_AR : PLATFORM_LABELS;
  const quoteSourceLabels = lang === 'ar' ? QUOTE_SOURCE_LABELS_AR : QUOTE_SOURCE_LABELS;
  const voiceLabels = lang === 'ar' ? VOICE_LABELS_AR : VOICE_LABELS;
  const awarenessLabels = lang === 'ar' ? AWARENESS_LABELS_AR : AWARENESS_LABELS;
  const d = item.details;
  const subtitle =
    item.type === 'ad'
      ? [d.platform && platformLabels[d.platform], d.advertiser, d.format && (lang === 'ar' ? FORMAT_LABELS_AR[d.format] : d.format)].filter(Boolean).join(' · ')
      : item.type === 'shop'
        ? d.domain
        : item.type === 'quote'
          ? [d.source && quoteSourceLabels[d.source], d.topic].filter(Boolean).join(' · ')
          : [d.price !== undefined && formatPrice(d.price, d.currency), d.shopDomain].filter(Boolean).join(' · ');

  return (
    <button type="button" className="card" onClick={onOpen}>
      {safeImageUrl(item.imageUrl) ? (
        <div className="card-media">
          <img src={safeImageUrl(item.imageUrl)!} alt="" loading="lazy" />
          <span className={`badge type-${item.type}`}>{typeLabel}</span>
        </div>
      ) : (
        <div className="card-media-compact">
          <span className={`badge type-${item.type}`}>{typeLabel}</span>
          {item.type === 'quote' && <span className="quote-mark-inline" aria-hidden="true">“</span>}
        </div>
      )}
      <div className="card-body">
        <div className="card-title"><bdi>{item.title}</bdi></div>
        {item.type === 'quote' && d.kinds && d.kinds.length > 0 && (
          <div className="chips">
            {d.kinds.map((k) => (
              <span key={k} className={`kind-chip kind-${k} on`}>
                {voiceLabels[k]}
              </span>
            ))}
          </div>
        )}
        {item.type === 'ad' && (d.awareness || d.persona || d.angle) && (
          <div className="chips">
            {d.awareness && <span className="guard-pill info">{awarenessLabels[d.awareness]}</span>}
            {d.persona && <span className="chip">{d.persona}</span>}
            {d.angle && <span className="chip">{d.angle}</span>}
          </div>
        )}
        {item.type === 'ad' && d.hookText && (
          <p className="card-hook-preview">
            <strong>{bi('Hook:', 'الجملة الافتتاحية:')}</strong> {d.hookText}
            {isColdAwareness(d.awareness) && inspectHookLine(d.hookText, productKeyword).leaksProduct && (
              <span className="claim amber" style={{ marginInlineStart: 6 }}>{bi('Names product in line 1', 'يذكر المنتج في السطر الأول')}</span>
            )}
          </p>
        )}
        {subtitle && (
          <div className="card-sub">
            {item.type === 'shop' || item.type === 'product' ? <bdi dir="ltr">{subtitle}</bdi> : subtitle}
          </div>
        )}
        <div className="card-meta">
          <NicheBadge id={item.niche} />
          {item.rating !== null && (
            <span className="stars" aria-label={bi(`${item.rating} of 5`, `${item.rating} من 5`)}>
              {'★'.repeat(item.rating)}
              <span className="stars-off">{'★'.repeat(5 - item.rating)}</span>
            </span>
          )}
        </div>
        {item.tags.length > 0 && (
          <div className="chips">
            {item.tags.slice(0, 4).map((t) => (
              <span key={t} className="chip">
                #{t}
              </span>
            ))}
            {item.tags.length > 4 && <span className="chip muted">+{item.tags.length - 4}</span>}
          </div>
        )}
        <ClaimFlags text={itemClaimText(item)} health={nicheHealthChecks(item.niche)} />
        {item.notes && <p className="card-notes">{item.notes}</p>}
      </div>
    </button>
  );
}
