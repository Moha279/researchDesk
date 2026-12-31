import type { ReactNode } from 'react';
import { ChartCard } from './ChartCard.tsx';
import { LineChart } from './charts.tsx';
import { useI18n } from './i18n.tsx';
import { daySpan, isFlatSeries } from '../shared/insights.ts';
import { SOURCE_LABEL, type ReviewReading } from '../shared/reviews.ts';
import {
  flatReviewsMessage,
  formatDaysAr,
  formatReviewsCountAr,
  localizeCountInsight,
  localizeReviewShapeNote,
  localizeReviewsUnavailable,
} from '../shared/shop-ar.ts';
import type { ShopReport } from '../shared/shop.ts';

/** Fewer days than this cannot show a change, so no chart and no growth numbers yet. */
const MIN_DAYS = 7;

const pct = (n: number | null) => (n === null ? null : `${Math.round(n * 1000) / 10}%`);

/** One platform reading as a line: count, rating, star shape, platform and date. */
function ReadingLine({ label, r, lang }: { label: ReactNode; r: ReviewReading; lang: 'en' | 'ar' }) {
  const shape = [pct(r.fiveShare) && `${pct(r.fiveShare)} 5★`, pct(r.lowShare) && `${pct(r.lowShare)} 1–2★`].filter(Boolean).join(' · ');
  return (
    <p className="review-line">
      <span className="muted small">{label} ·</span>{' '}
      <strong>{lang === 'ar' ? formatReviewsCountAr(r.count) : `${r.count.toLocaleString('en')} reviews`}</strong>
      {r.rating !== null && (
        r.source === 'trustpilot'
          ? <> · <bdi dir="ltr">TrustScore {r.rating.toFixed(1)}</bdi></>
          : <> · <bdi dir="ltr">{r.rating.toFixed(1)}★</bdi></>
      )}
      {shape && <span className="muted"> · <bdi dir="ltr">{shape}</bdi></span>}
      <span className="muted small">
        {' '}
        {lang === 'ar' ? 'عبر' : 'via'} <bdi dir="ltr">{SOURCE_LABEL[r.source]}</bdi>
        {r.asOf && (
          <>
            {lang === 'ar' ? ' · حتى ' : ' · as of '}
            <bdi dir="ltr"><time dateTime={r.asOf} className="nowrap-date">{r.asOf}</time></bdi>
          </>
        )}
      </span>
    </p>
  );
}

/** Reviews from the store's review platform only; numbers written on the store's own pages are never counted. */
export function ReviewsCard({ report }: { report: ShopReport }) {
  const { lang, bi } = useI18n();
  const series = report.reviews;
  const { hero, store, trustpilot, shapeWarning } = report.reviewPlatforms;
  const heroTitle = report.scorecard.hero?.title;
  const span = daySpan(series?.points ?? []);
  const enough = span >= MIN_DAYS;
  const flat = Boolean(series && enough && isFlatSeries(series.points));
  const insight = series && enough && !flat ? localizeCountInsight(series.points, 'reviews', lang) : null;
  const source =
    lang === 'ar'
      ? `الأعداد من منصة مراجعات المتجر${series ? ` (${series.source})` : ''}، وتُقرأ مرة يوميًا` +
        `${report.tracked ? '' : ' للمنتج الرئيسي (تابع المتجر لعدّ 10 منتجات)'}. ` +
        'المراجعات المكتوبة داخل الصفحة نفسها لا تُحتسب.' +
        (series?.setChanged ? ' تغيّرت مجموعة المنتجات بعد حذف بعض المنتجات.' : '')
      : `Counts from the store's review platform${series ? ` (${series.source})` : ''}, read once a day` +
        `${report.tracked ? '' : ' for the main product (track the shop to count 10 products)'}. ` +
        'Reviews written on the page itself are not counted.' +
        (series?.setChanged ? ' The product set changed after products were removed.' : '');
  const anyReading = hero || store || trustpilot;
  return (
    <ChartCard title={bi('Customer reviews', 'مراجعات العملاء')} help="reviews" source={source} insight={insight}>
      {series && enough && !flat && (
        <LineChart
          ariaLabel={bi('Customer reviews over time', 'مراجعات العملاء مع الوقت')}
          data={series.points.map((p) => ({ label: p.date.slice(5), value: p.value }))}
        />
      )}
      {hero && (
        <ReadingLine
          label={
            heroTitle
              ? lang === 'ar'
                ? <>المنتج الرئيسي · <bdi>{heroTitle}</bdi></>
                : `Main product · ${heroTitle}`
              : bi('Main product', 'المنتج الرئيسي')
          }
          r={hero}
          lang={lang}
        />
      )}
      {store && <ReadingLine label={bi('Whole store', 'كامل المتجر')} r={store} lang={lang} />}
      {trustpilot && (
        <ReadingLine
          label={lang === 'ar' ? <><bdi dir="ltr">Trustpilot</bdi> (كامل المتجر)</> : 'Trustpilot (whole store)'}
          r={trustpilot}
          lang={lang}
        />
      )}
      {flat && <p className="chart-reading">{flatReviewsMessage(span, lang)}</p>}
      {series && !enough && (
        <p className="muted small">
          {lang === 'ar'
            ? `يظهر مخطط النمو بعد ${formatDaysAr(MIN_DAYS)} من القياس (${formatDaysAr(span)} حتى الآن).`
            : `A growth chart appears after ${MIN_DAYS} days of counts (${span === 1 ? '1 day' : `${span} days`} so far).`}
        </p>
      )}
      {shapeWarning && <p className="shape-note">{localizeReviewShapeNote(lang)}</p>}
      {report.reviewsUnavailable && <p className="muted">{localizeReviewsUnavailable(report.reviewsUnavailable, lang)}</p>}
      {!anyReading && !report.reviewsUnavailable && (
        <p className="muted">
          {bi(
            "Not read yet. Review counts come from the store's review platform (Judge.me, Okendo, Trustpilot…) after the next check. Reviews written on the page are not counted.",
            'لم تُقرأ بعد. تأتي أعداد المراجعات من منصة مراجعات المتجر (Judge.me، Okendo، Trustpilot…) بعد الفحص التالي. المراجعات المكتوبة داخل الصفحة لا تُحتسب.',
          )}
        </p>
      )}
    </ChartCard>
  );
}
