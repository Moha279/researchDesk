import { Heading } from './Help.tsx';
import { nicheHealthChecks } from '../shared/niche-registry.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { safeHttpUrl } from './url.ts';
import { formatPrice, timeAgo } from './format.ts';
import { useI18n } from './i18n.tsx';
import { formatRelativeTime } from '../shared/i18n.ts';
import { formatDaysAr, localizeOfferHeadline, localizeOfferUnavailable } from '../shared/shop-ar.ts';
import { ClaimFlags } from './ClaimFlags.tsx';
import { useShowAll } from './ShowAll.tsx';
import type { LookupResult, ProductOffer, ShopReport } from '../shared/shop.ts';

type ShopResult = Extract<LookupResult, { kind: 'shop' }>;
type OfferFilter = 'all' | 'bundle' | 'sub' | 'guarantee' | 'extras';

export function OffersPanel({ report, onUpdated }: { report: ShopReport; onUpdated: (r: ShopResult) => void }) {
  const { lang, bi } = useI18n();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<OfferFilter>('all');
  const mountedRef = useRef(true);
  const domainRef = useRef(report.domain);
  domainRef.current = report.domain;
  const offers = report.offers;
  const money = (n: number) => formatPrice(n, report.currency);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const read = async () => {
    const targetDomain = report.domain;
    setReading(true);
    setError(null);
    try {
      const res = await api.readOffers(targetDomain);
      if (mountedRef.current && domainRef.current === targetDomain && res.kind === 'shop') onUpdated(res);
    } catch (e) {
      if (mountedRef.current && domainRef.current === targetDomain) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && domainRef.current === targetDomain) setReading(false);
    }
  };

  const counts = useMemo(() => {
    const prods = offers?.products ?? [];
    return {
      all: prods.length,
      bundle: prods.filter((p) => p.tiers.length > 0).length,
      sub: prods.filter((p) => p.subscriptions.length > 0).length,
      guarantee: prods.filter((p) => p.guarantee !== null).length,
      extras: prods.filter((p) => p.freeGift || p.freeShipping || p.trial).length,
    };
  }, [offers]);

  const shown = useMemo(() => {
    const prods = offers?.products ?? [];
    if (filter === 'bundle') return prods.filter((p) => p.tiers.length > 0);
    if (filter === 'sub') return prods.filter((p) => p.subscriptions.length > 0);
    if (filter === 'guarantee') return prods.filter((p) => p.guarantee !== null);
    if (filter === 'extras') return prods.filter((p) => p.freeGift || p.freeShipping || p.trial);
    return prods;
  }, [offers, filter]);

  const { shown: rows, button } = useShowAll(shown);
  const whenRead = (iso: string) => (lang === 'ar' ? formatRelativeTime(iso, 'ar') : timeAgo(iso));

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="offers">{bi('Offers', 'العروض')}</Heading>
        <button type="button" className="btn" onClick={read} disabled={reading || !report.productsAvailable}>
          {reading
            ? bi('Reading up to 30 products…', 'جارٍ قراءة حتى 30 منتجًا…')
            : offers
              ? bi('Read again', 'إعادة القراءة')
              : bi('Read offers', 'قراءة العروض')}
        </button>
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!report.productsAvailable && (
        <p className="muted">
          {bi('Not available: this store hides its product list.', 'غير متاح: هذا المتجر يخفي قائمة منتجاته.')}
        </p>
      )}
      {report.productsAvailable && !offers && !reading && (
        <p className="muted">
          {bi(
            'Reads up to 30 of the newest product pages: bundles, subscription discounts, guarantees, gifts and price per unit.',
            'يقرأ حتى 30 من أحدث صفحات المنتجات: الباقات، وخصومات الاشتراك، والضمانات، والهدايا، والسعر لكل وحدة.',
          )}
        </p>
      )}
      {offers && (
        <>
          <div className="insight-banner">
            <span>{localizeOfferHeadline(offers.headline, lang)}</span>
          </div>
          {offers.unavailableReason && (
            <p className={offers.products.length ? 'backup-error' : 'muted'}>
              {offers.products.length
                ? lang === 'ar'
                  ? `فشلت المحاولة الأخيرة (${localizeOfferUnavailable(offers.unavailableReason, 'ar')}). يتم عرض العروض المقروءة ${whenRead(offers.readAt)}.`
                  : `The last attempt failed (${offers.unavailableReason}). Showing offers read ${whenRead(offers.readAt)}.`
                : localizeOfferUnavailable(offers.unavailableReason, lang)}
            </p>
          )}
          {offers.products.length > 0 && (
            <>
              <div className="offer-filter-pills">
                {(
                  [
                    ['all', bi(`All products (${counts.all})`, `كل المنتجات (${counts.all})`)],
                    ['bundle', bi(`Bundles (${counts.bundle})`, `الباقات (${counts.bundle})`)],
                    ['sub', bi(`Subscribe & save (${counts.sub})`, `اشترك ووفّر (${counts.sub})`)],
                    ['guarantee', bi(`Guarantee (${counts.guarantee})`, `الضمان (${counts.guarantee})`)],
                    ['extras', bi(`Gifts & shipping (${counts.extras})`, `الهدايا والشحن (${counts.extras})`)],
                  ] as [OfferFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filter === key}
                    className={`chip-toggle ${filter === key ? 'on' : ''}`}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="table-wrap">
                <table className="offers">
                  <thead>
                    <tr>
                      <th>{bi('Product', 'المنتج')}</th>
                      <th>{bi('Bundles', 'الباقات')}</th>
                      <th>{bi('Subscribe & save', 'اشترك ووفّر')}</th>
                      <th>{bi('Guarantee', 'الضمان')}</th>
                      <th>{bi('Extras', 'الإضافات')}</th>
                      <th>{bi('Per unit', 'لكل وحدة')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="muted">
                          {bi('No products match this offer filter.', 'لا توجد منتجات تطابق فلتر العروض هذا.')}
                        </td>
                      </tr>
                    ) : (
                      rows.map((o) => (
                        <OfferRow key={o.productId} offer={o} money={money} health={nicheHealthChecks(report.niche)} lang={lang} />
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {button}
            </>
          )}
          <p className="muted small">
            {lang === 'ar'
              ? `قُرئت ${whenRead(offers.readAt)} · الخط المنقّط يعني تقديرًا من نص الصفحة. مرّر المؤشر لعرض النص الأصلي.`
              : `Read ${whenRead(offers.readAt)} · a dotted line means a guess from the page text. Hover to see the words.`}
          </p>
        </>
      )}
    </section>
  );
}

function OfferRow({ offer, money, health, lang }: { offer: ProductOffer; money: (n: number) => string; health: boolean; lang: 'en' | 'ar' }) {
  const fromText = (quote: string) => (lang === 'ar' ? `من نص الصفحة: "${quote}"` : `From page text: "${quote}"`);
  const extras = [
    offer.freeGift && { label: lang === 'ar' ? 'هدية مجانية' : 'Free gift', quote: offer.freeGift },
    offer.freeShipping && { label: lang === 'ar' ? 'شحن مجاني' : 'Free shipping', quote: offer.freeShipping },
    offer.trial && { label: lang === 'ar' ? 'تجربة' : 'Trial', quote: offer.trial },
  ].filter(Boolean) as { label: string; quote: string }[];
  const offerHref = safeHttpUrl(offer.url);
  return (
    <tr>
      <td>
        {offerHref ? (
          <a href={offerHref} target="_blank" rel="noreferrer noopener">
            {lang === 'ar' ? <bdi>{offer.title}</bdi> : offer.title}
          </a>
        ) : (
          lang === 'ar' ? <bdi>{offer.title}</bdi> : offer.title
        )}
        <ClaimFlags health={health} text={[offer.title, offer.guarantee?.quote, offer.freeGift, offer.trial].filter(Boolean).join(' ')} />
      </td>
      <td>
        {offer.tiers.length === 0 ? (
          '—'
        ) : (
          <div className="offer-pill-stack">
            {offer.tiers.map((t) => (
              <span key={t.label} className="offer-tier-pill">
                {lang === 'ar' ? <bdi>{t.label}</bdi> : t.label} <strong><bdi dir="ltr">{money(t.price)}</bdi></strong>
                {t.quantity && t.quantity > 1 && t.unitPrice !== null && (
                  <span className="muted">
                    {' '}
                    ({lang === 'ar' ? <><bdi dir="ltr">{money(t.unitPrice)}</bdi> للوحدة</> : `${money(t.unitPrice)}/ea`})
                  </span>
                )}
              </span>
            ))}
          </div>
        )}
      </td>
      <td>
        {offer.subscriptions.length ? (
          <div className="offer-pill-stack">
            {offer.subscriptions.map((s) => (
              <span key={s.label} className="badge-inline">
                <bdi dir="ltr">-{s.percent}%</bdi> · {lang === 'ar' ? <bdi>{s.label}</bdi> : s.label}
              </span>
            ))}
          </div>
        ) : (
          '—'
        )}
      </td>
      <td>
        {offer.guarantee ? (
          <span className="offer-tier-pill guess" title={fromText(offer.guarantee.quote)}>
            {lang === 'ar' ? formatDaysAr(offer.guarantee.days) : `${offer.guarantee.days}-day`}
          </span>
        ) : (
          '—'
        )}
      </td>
      <td>
        {extras.length ? (
          <div className="offer-pill-stack">
            {extras.map((x) => (
              <span key={x.label} className="offer-tier-pill guess" title={fromText(x.quote)}>
                {x.label}
              </span>
            ))}
          </div>
        ) : (
          '—'
        )}
      </td>
      <td>
        {offer.unitPrice ? (
          <span className="offer-tier-pill guess" title={fromText(offer.pack?.quote ?? '')}>
            <bdi dir="ltr">{money(offer.unitPrice.value)} / {offer.unitPrice.unit}</bdi>
          </span>
        ) : (
          '—'
        )}
      </td>
    </tr>
  );
}
