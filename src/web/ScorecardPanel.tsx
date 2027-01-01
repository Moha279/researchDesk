import { Heading } from './Help.tsx';
import { useState } from 'react';
import { api } from './api.ts';
import { safeHttpUrl, safeImageUrl } from './url.ts';
import { formatPrice } from './format.ts';
import { gaugeArc } from '../shared/insights.ts';
import { useI18n } from './i18n.tsx';
import {
  formatDaysAr,
  localizeHeroHow,
  localizeHeroNote,
  localizeMomentumLabel,
  localizeRankChangeText,
  localizeShopTakeaway,
  localizeSignalLabel,
  localizeSignalReason,
} from '../shared/shop-ar.ts';
import { SOURCE_LABEL } from '../shared/reviews.ts';
import { ageLabel } from '../shared/store-age.ts';
import { localizeAgeLabel } from '../shared/shop-ar.ts';
import type { ShopReport } from '../shared/shop.ts';

const TIER_TEXT = {
  high: 'Good signs',
  mid: 'Mixed signs',
  low: 'Weak signs',
} as const;

const TIER_TEXT_AR = {
  high: 'مؤشرات إيجابية',
  mid: 'مؤشرات متباينة',
  low: 'مؤشرات ضعيفة',
} as const;

/** The short answer about a store: one sentence, its main product, and the score with its reasons (scorecard spec). */
export function ScorecardPanel({ report, onChanged }: { report: ShopReport; onChanged: (r: ShopReport) => void }) {
  const { lang, bi } = useI18n();
  const s = report.scorecard;
  const [error, setError] = useState<string | null>(null);
  const pickAutomatically = async () => {
    try {
      onChanged(await api.setHero(report.domain, null));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const rank = report.ranks.at(-1)?.rank ?? null;
  const { hero: heroReviews, store, trustpilot } = report.reviewPlatforms;
  const reviews = heroReviews ?? store ?? trustpilot;
  const { minPrice, maxPrice, medianPrice } = report.stats;
  const ageInfo = report.age ? (lang === 'ar' ? localizeAgeLabel(report.age, new Date(), 'ar') : ageLabel(report.age, new Date())) : null;
  const priceFact =
    minPrice === null
      ? null
      : minPrice === maxPrice
        ? lang === 'ar'
          ? <>جميع الأسعار <bdi dir="ltr">{formatPrice(minPrice, report.currency)}</bdi></>
          : `All prices ${formatPrice(minPrice, report.currency)}`
        : lang === 'ar'
          ? (
            <>
              الأسعار من <bdi dir="ltr">{formatPrice(minPrice, report.currency)}</bdi> إلى{' '}
              <bdi dir="ltr">{formatPrice(maxPrice!, report.currency)}</bdi>، والسعر المعتاد{' '}
              <bdi dir="ltr">{formatPrice(medianPrice!, report.currency)}</bdi>
            </>
          )
          : `Prices ${formatPrice(minPrice, report.currency)} to ${formatPrice(maxPrice!, report.currency)}, typical price ${formatPrice(medianPrice!, report.currency)}`;
  const momentumLabel = localizeMomentumLabel(lang);
  const heroNote = localizeHeroNote(s.heroNote, lang);

  return (
    <section className="panel scorecard">
      <Heading level={2} help="scorecard">{bi('How this store is doing', 'كيف يؤدي هذا المتجر')}</Heading>
      <p className="shop-takeaway">{localizeShopTakeaway(report, lang)}</p>

      <div className="answer-grid">
        <div className="answer-card hero-product">
          {safeImageUrl(s.hero?.imageUrl) && <img src={safeImageUrl(s.hero?.imageUrl)!} alt="" loading="lazy" />}
          <div>
            <span className="tile-label">{bi('Main product', 'المنتج الرئيسي')}</span>
            {s.hero ? (
              <>
                {safeHttpUrl(s.hero.url) ? (
                  <a className="answer-title" href={safeHttpUrl(s.hero.url)!} target="_blank" rel="noreferrer noopener">
                    {lang === 'ar' ? <bdi>{s.hero.title}</bdi> : s.hero.title}
                  </a>
                ) : (
                  <span className="answer-title">{lang === 'ar' ? <bdi>{s.hero.title}</bdi> : s.hero.title}</span>
                )}
                <span className="muted small">
                  {s.hero.price !== null && <strong className="answer-price"><bdi dir="ltr">{formatPrice(s.hero.price, report.currency)}</bdi></strong>}{' '}
                  {localizeHeroHow(s.hero.how, lang)}
                </span>
                {s.hero.how === 'your pick' && (
                  <button type="button" className="link-button small" onClick={pickAutomatically}>
                    {bi('Pick automatically', 'اختر تلقائيًا')}
                  </button>
                )}
              </>
            ) : (
              <span className="muted">{bi('This store hides its products.', 'هذا المتجر يخفي منتجاته.')}</span>
            )}
          </div>
        </div>
        <div className="answer-card">
          <span className="tile-label">{bi('Momentum', 'الزخم')}</span>
          <span className="tile-value">
            {s.score === null ? '—' : <bdi dir="ltr"><span className={`score-tier-${gaugeArc(s.score).tier}`}>{s.score}</span><span className="score-max"> / 100</span></bdi>}
          </span>
          <span className="muted small">
            {s.score === null
              ? bi('Needs at least 2 signals', 'يحتاج إلى إشارتين على الأقل')
              : (lang === 'ar' ? TIER_TEXT_AR : TIER_TEXT)[gaugeArc(s.score).tier]}{' '}
            ·{' '}
            {lang === 'ar'
              ? `${s.basedOn} من ${s.total} إشارات متاحة`
              : `${s.basedOn} of ${s.total} signals known`}
          </span>
        </div>
        <div className="answer-card">
          <span className="tile-label">{bi('Traffic rank', 'ترتيب الزيارات')}</span>
          <span className="tile-value">{rank ? <bdi dir="ltr">#{rank.toLocaleString('en')}</bdi> : '—'}</span>
          <span className="muted small">
            {localizeRankChangeText(report.ranks, lang) ??
              (rank
                ? bi('Lower means more visitors', 'الرقم الأقل يعني زوارًا أكثر')
                : bi('Not in the top 1 million sites', 'ليس ضمن أفضل مليون موقع'))}
          </span>
        </div>
        <div className="answer-card">
          <span className="tile-label">{bi('Reviews', 'المراجعات')}</span>
          <span className="tile-value">{reviews ? reviews.count.toLocaleString('en') : '—'}</span>
          <span className="muted small">
            {reviews
              ? lang === 'ar'
                ? (
                  <>
                    {reviews.rating !== null && <><bdi dir="ltr">{reviews.rating.toFixed(1)}★</bdi> · </>}
                    {reviews === heroReviews ? 'المنتج الرئيسي' : 'كامل المتجر'}، <bdi dir="ltr">{SOURCE_LABEL[reviews.source]}</bdi>
                  </>
                )
                : `${reviews.rating !== null ? `${reviews.rating.toFixed(1)}★ · ` : ''}${reviews === heroReviews ? 'main product' : 'whole store'}, ${SOURCE_LABEL[reviews.source]}`
              : report.reviewsUnavailable
                ? bi('No review platform we can read', 'لا توجد منصة مراجعات يمكننا قراءتها')
                : bi('Read on the next check', 'تُقرأ في الفحص التالي')}
          </span>
        </div>
      </div>

      {(priceFact || ageInfo?.text) && (
        <p className="muted">
          {priceFact}
          {priceFact && ageInfo?.text && ' · '}
          {ageInfo?.text}
        </p>
      )}

      {heroNote && (
        <p className="muted small">
          {heroNote}{' '}
          <button type="button" className="link-button small" onClick={pickAutomatically}>
            {bi('Clear my pick', 'إلغاء اختياري')}
          </button>
        </p>
      )}
      {error && <div className="alert" role="alert">{error}</div>}

      <details className="advanced">
        <summary>
          <strong>
            {s.score === null
              ? bi('The 5 signals', 'الإشارات الخمس')
              : lang === 'ar'
                ? `لماذا التقييم ${s.score}`
                : `Why the score is ${s.score}`}
          </strong>{' '}
          <span className="muted small">
            {lang === 'ar' ? momentumLabel : momentumLabel[0].toUpperCase() + momentumLabel.slice(1)}
          </span>
        </summary>
        <ul className="signal-list">
          {s.signals.map((x) => {
            const reason = localizeSignalReason(x, lang);
            return (
              <li key={x.id} className={x.score === null ? 'missing' : ''}>
                <span className="signal-name">
                  {localizeSignalLabel(x, lang)} <span className="muted small">{x.weight}%</span>
                </span>
                <span className="signal-score">{x.score ?? '—'}</span>
                <div className="score-bar thin" aria-hidden="true">
                  <div style={{ width: `${x.score ?? 0}%` }} />
                </div>
                <span className="signal-reason muted small" title={reason}>
                  {reason}
                  {x.asOf && x.score !== null && (
                    lang === 'ar' ? (
                      <> · حتى <bdi dir="ltr">{x.asOf}</bdi></>
                    ) : (
                      ` · as of ${x.asOf}`
                    )
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="muted small">
          {lang === 'ar'
            ? `تغييرات العروض خلال آخر ${formatDaysAr(90)}: ${s.offerChanges90d}.`
            : `Offer changes in the last 90 days: ${s.offerChanges90d}.`}
        </p>
      </details>
    </section>
  );
}
