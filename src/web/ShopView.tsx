import { Heading, Help } from './Help.tsx';
import { AgeBadge } from './AgeBadge.tsx';
import { filterProducts, productTypes, vendors, type ProductFilter } from '../shared/product-filter.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { navigate } from './route.ts';
import { safeHttpUrl, safeImageUrl } from './url.ts';
import { BarChart, LineChart } from './charts.tsx';
import { ChartCard } from './ChartCard.tsx';
import { OffersPanel } from './OffersPanel.tsx';
import { MarginsPanel } from './MarginsPanel.tsx';
import { PoliciesPanel } from './PoliciesPanel.tsx';
import { FunnelsPanel } from './FunnelsPanel.tsx';
import { ReviewsCard } from './ReviewsCard.tsx';
import { HistoryPanel } from './HistoryPanel.tsx';
import { CompareButton } from './CompareButton.tsx';
import { CopyButton } from './CopyButton.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { PageTabs } from './PageTabs.tsx';
import { useShowAll } from './ShowAll.tsx';
import { invalidateStepTrailCache } from './StepTrail.tsx';
import { TeardownButton } from './TeardownButton.tsx';
import { ScorecardPanel } from './ScorecardPanel.tsx';
import { ClaimFlags } from './ClaimFlags.tsx';
import {
  googleAdsBuildPrompt,
  intenseMarketResearchPrompt,
  shopPrompt,
} from '../shared/claude-export.ts';
import { formatRelativeTime } from '../shared/i18n.ts';
import { formatFreeShipping } from '../shared/policies.ts';
import { readAll, sortChanges } from '../shared/shop-overview.ts';
import {
  CHANGE_LABEL_AR,
  countryNameLocalized,
  formatChangesCountAr,
  formatDaysAr,
  formatFreeShippingAr,
  formatPagesAr,
  formatShortMonth,
  localizeAgeLabel,
  localizeChangeDetail,
  localizeFilterLeftOutReason,
  localizeLaunchInsight,
  localizeOfferHeadline,
  localizeRankInsight,
  localizeShopNote,
  SCAN_STEP_AR,
  TECH_CATEGORY_AR,
} from '../shared/shop-ar.ts';
import { AdLibraryButtons } from './AdLibraryButtons.tsx';
import { ItemEditor, type EditorDefaults } from './ItemEditor.tsx';
import { formatPercent, formatPrice, shortMonth, timeAgo } from './format.ts';
import { useI18n } from './i18n.tsx';
import type { Folder } from '../shared/types.ts';
import { NicheSelect } from './NicheSelect.tsx';
import { nicheHealthChecks } from '../shared/niche-registry.ts';
import type { LookupResult, ShopProduct, ShopReport, TechCategory, TechHit } from '../shared/shop.ts';

type ShopResult = Extract<LookupResult, { kind: 'shop' }>;
type ProductSort = 'newest' | 'price-desc' | 'price-asc' | 'sale';
type ShopSection = 'overview' | 'offers' | 'policies' | 'history' | 'products';

const FIRST_PRODUCTS = 12;
const PAGE_SIZE = 48;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Props {
  domain: string;
  folders: Folder[];
  onFoldersChanged: () => void;
}

type ReadNote =
  | { ok: true }
  | { ok: false; worked: number; total: number; failures: { name: string; message: string }[] };

export function ShopView({ domain, folders, onFoldersChanged }: Props) {
  const { lang, bi } = useI18n();
  const [result, setResult] = useState<ShopResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState<EditorDefaults | null>(null);
  const [section, setSection] = useState<ShopSection>('overview');
  /** What "Scan this store" is doing now, and how it ended. */
  const [readingAll, setReadingAll] = useState<{ name: string; index: number; total: number } | null>(null);
  const [readNote, setReadNote] = useState<ReadNote | null>(null);
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const domainRef = useRef(domain);
  domainRef.current = domain;

  const load = async (refresh: boolean) => {
    const seq = ++reqSeqRef.current;
    setError(null);
    if (refresh) setRefreshing(true);
    try {
      const res = await api.lookup(domain, refresh);
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      if (res.kind === 'shop') {
        setResult(res);
        invalidateStepTrailCache();
      }
    } catch (e) {
      if (mountedRef.current && seq === reqSeqRef.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && seq === reqSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    setSection('overview');
    setReadingAll(null);
    setReadNote(null);
    load(false);
    return () => {
      mountedRef.current = false;
      reqSeqRef.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain]);

  const toggleTracked = () => result && updateReport(api.trackShop(domain, !result.report.tracked));

  /** Runs the offers, policies and landing page reads one after another. Only starts on a click. */
  const scanStore = async () => {
    if (!result || readingAll) return;
    const target = domain;
    const current = () => mountedRef.current && domainRef.current === target;
    const step = (name: string, call: (d: string) => Promise<LookupResult>, problem: (r: ShopReport) => string | null | undefined) => ({
      name,
      run: async () => {
        const res = await call(target);
        if (res.kind !== 'shop') throw new Error('This store could not be read.');
        if (current()) setResult(res);
        const failed = problem(res.report);
        if (failed) throw new Error(failed);
      },
    });
    const steps = [
      ...(result.report.productsAvailable ? [step('offers', api.readOffers, (r) => r.offers?.unavailableReason)] : []),
      step('policies', api.readPolicies, (r) => r.policies?.lastError),
      step('landing pages', api.readFunnels, (r) => r.funnels?.lastError),
    ];
    setReadNote(null);
    const failures = await readAll(steps, (name, i) => setReadingAll({ name, index: i, total: steps.length }), current);
    if (!current()) return;
    setReadingAll(null);
    setReadNote(
      failures.length === 0
        ? { ok: true }
        : { ok: false, worked: steps.length - failures.length, total: steps.length, failures },
    );
  };

  const updateReport = (call: Promise<ShopReport>) => {
    const target = domain;
    call
      .then((report) => {
        if (!mountedRef.current || domainRef.current !== target) return;
        setResult((cur) => (cur ? { ...cur, report } : cur));
        invalidateStepTrailCache();
      })
      .catch((e: unknown) => {
        if (mountedRef.current && domainRef.current === target) setError(e instanceof Error ? e.message : String(e));
      });
  };
  const updateResult = (res: ShopResult) => {
    if (mountedRef.current && domainRef.current === res.report.domain) setResult(res);
  };

  const whenAgo = (iso: string) => (lang === 'ar' ? formatRelativeTime(iso, 'ar') : timeAgo(iso));
  const stepLabel = (name: string) => (lang === 'ar' ? (SCAN_STEP_AR[name] ?? name) : name);

  if (loading) {
    return (
      <main className="main">
        <BackLink />
        <div className="loading">
          <div className="spinner" aria-hidden="true" />
          <p>
            {lang === 'ar' ? (
              <>جارٍ فحص <strong><bdi dir="ltr">{domain}</bdi></strong>…</>
            ) : (
              <>Checking <strong>{domain}</strong>…</>
            )}
            <br />
            <span className="muted">
              {bi(
                'Reading its public store pages. This takes a few seconds.',
                'جارٍ قراءة صفحات المتجر العامة. سيستغرق ذلك بضع ثوانٍ.',
              )}
            </span>
          </p>
        </div>
      </main>
    );
  }

  if (!result) {
    return (
      <main className="main">
        <BackLink />
        <div className="alert" role="alert">
          {error ?? bi('Nothing found.', 'لم يُعثر على شيء.')}
        </div>
        <button type="button" className="btn" onClick={() => load(true)}>
          {bi('Try again', 'إعادة المحاولة')}
        </button>
      </main>
    );
  }

  const { report, links } = result;
  const allRead = (!!report.offers || !report.productsAvailable) && !!report.policies && !!report.funnels;
  const askTitle = lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude.' : undefined;
  const askDone = bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude');

  return (
    <main className="main shop-page">
      <BackLink />

      <header className="shop-head">
        <div className="shop-avatar large">
          {safeImageUrl(report.imageUrl) ? <img src={safeImageUrl(report.imageUrl)!} alt="" /> : report.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="shop-head-main">
          <Heading level={1} help="shop-page"><bdi>{report.name}</bdi></Heading>
          <div className="shop-meta muted">
            {safeHttpUrl(report.url) ? (
              <a href={safeHttpUrl(report.url)!} target="_blank" rel="noreferrer noopener">
                <bdi dir="ltr">{report.domain}</bdi> ↗
              </a>
            ) : (
              <bdi dir="ltr">{report.domain}</bdi>
            )}
            <span>{report.isShopify ? 'Shopify' : bi('Not Shopify', 'ليس Shopify')}</span>
            {report.country && <span>{countryNameLocalized(report.country, lang)}</span>}
            {report.currency && (
              <span>{lang === 'ar' ? `الأسعار بعملة ${report.currency}` : `Prices in ${report.currency}`}</span>
            )}
            <span>
              {lang === 'ar' ? `فُحص ${whenAgo(report.checkedAt)}` : `Checked ${whenAgo(report.checkedAt)}`}
              <Help id="track" />
            </span>
            {report.previousCheckAt && report.changes.length > 0 && (
              <button type="button" className="link-button" onClick={() => setSection('history')}>
                {lang === 'ar'
                  ? formatChangesCountAr(report.changes.length)
                  : `${report.changes.length} change${report.changes.length === 1 ? '' : 's'}`}
              </button>
            )}
          </div>
        </div>
        <div className="shop-actions">
          <button
            type="button"
            className={`btn ${allRead ? '' : 'primary'}`}
            onClick={scanStore}
            disabled={readingAll !== null || refreshing}
            title={bi(
              'Reads their offers, policies and landing pages, one after another',
              'يقرأ العروض والسياسات وصفحات الهبوط واحدة تلو الأخرى',
            )}
          >
            {readingAll
              ? bi('Scanning…', 'جارٍ الفحص…')
              : allRead
                ? bi('Scan this store again', 'إعادة فحص المتجر')
                : bi('Scan this store', 'افحص هذا المتجر')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={toggleTracked}
            aria-pressed={report.tracked}
            title={bi(
              'Re-check this shop every day while the app is open, to build its history',
              'يعيد فحص هذا المتجر يوميًا أثناء فتح التطبيق لبناء سجله الزمني',
            )}
          >
            {report.tracked ? bi('✓ Tracked daily', '✓ متابَع يوميًا') : bi('Track daily', 'متابعة يومية')}
          </button>
          <MoreMenu>
            <button type="button" className="btn" onClick={() => load(true)} disabled={refreshing || readingAll !== null}>
              {refreshing ? bi('Checking…', 'جارٍ الفحص…') : bi('Check again', 'فحص مجددًا')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                setSaving({
                  folderIds: [],
                  niche: null,
                  prefill: {
                    type: 'shop',
                    title: report.name,
                    url: report.url,
                    imageUrl: report.imageUrl,
                    details: { domain: report.domain },
                  },
                })
              }
            >
              {bi('Save shop', 'حفظ المتجر')}
            </button>
            <div className="more-row">
              <button
                type="button"
                className="btn"
                aria-pressed={report.mine}
                title={bi(
                  'Your own store, or the one you plan. The Gaps page shows where it stands against the others.',
                  'متجرك الخاص، أو المتجر الذي تخطط له. تعرض صفحة فجوات السوق موقفه مقارنة بالآخرين.',
                )}
                onClick={() => updateReport(api.setMine(domain, !report.mine))}
              >
                {report.mine ? bi('★ My store', '★ متجري') : bi('Mark as my store', 'تعيين كمتجري')}
              </button>
              <Help id="my-store" />
            </div>
            <div className="more-row">
              <CompareButton domain={report.domain} />
              <Help id="compare" />
            </div>
            <div className="more-title">
              {bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
            </div>
            <CopyButton
              label={bi('This shop report', 'تقرير هذا المتجر')}
              doneLabel={askDone}
              title={askTitle}
              text={() => shopPrompt(report)}
            />
            <CopyButton
              label={bi('9-step market research', 'بحث سوق من 9 خطوات')}
              doneLabel={askDone}
              title={askTitle}
              text={() => intenseMarketResearchPrompt(report)}
            />
            <CopyButton
              label={bi('Google Ads plan', 'خطة إعلانات Google')}
              doneLabel={askDone}
              title={askTitle}
              text={() => googleAdsBuildPrompt(report)}
            />
            <div className="more-title">
              {bi('Niche', 'النيتش')} <Help id="niche" />
            </div>
            <NicheSelect
              value={report.niche}
              anyLabel={bi('Not set', 'غير محدد')}
              label={bi('Niche of this shop', 'نيتش هذا المتجر')}
              onChange={(v) => updateReport(api.setShopNiche(domain, typeof v === 'number' ? v : null))}
            />
          </MoreMenu>
        </div>
      </header>

      <div role="status" aria-live="polite">
        {readingAll && (
          <p className="read-all">
            {lang === 'ar'
              ? `جارٍ قراءة ${stepLabel(readingAll.name)} (${readingAll.index + 1} من ${readingAll.total})… يمكنك متابعة استخدام الصفحة.`
              : `Reading ${readingAll.name} (${readingAll.index + 1} of ${readingAll.total})… You can keep using the page.`}
          </p>
        )}
        {!readingAll && readNote && (
          <p className={readNote.ok ? 'read-all' : 'alert'}>
            {readNote.ok
              ? bi(
                  'Done. You can see the results under "How they sell" and in the tabs.',
                  'تم. يمكنك رؤية النتائج تحت «كيف يبيعون» وفي التبويبات.',
                )
              : lang === 'ar'
                ? `نجحت ${readNote.worked} من ${readNote.total} قراءات. تعذّرت قراءة: ${readNote.failures.map((x) => `${stepLabel(x.name)} (${x.message})`).join('، ')}`
                : `${readNote.worked} of ${readNote.total} reads worked. Not read: ${readNote.failures.map((x) => `${x.name} (${x.message})`).join(', ')}`}
          </p>
        )}
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

      {report.notes.length > 0 && (
        <ul className="notes">
          {report.notes.map((n) => (
            <li key={n}>{localizeShopNote(n, lang)}</li>
          ))}
        </ul>
      )}

      <PageTabs
        label={bi('Store sections', 'أقسام المتجر')}
        tabs={[
          ['overview', bi('Overview', 'نظرة عامة')],
          ['offers', bi('Offers and profit', 'العروض والربح')],
          ['policies', bi('Policies and landing pages', 'السياسات وصفحات الهبوط')],
          ['history', bi('History and apps', 'السجل والتطبيقات')],
          ['products', bi(`Products (${report.products.length})`, `المنتجات (${report.products.length})`)],
        ]}
        value={section}
        onChange={setSection}
      />

      {section === 'overview' && (
        <>
          <ScorecardPanel key={report.domain} report={report} onChanged={(r) => updateReport(Promise.resolve(r))} />

          {(report.offers || report.policies || report.funnels) && <HowTheySell report={report} onOpen={setSection} />}

          <div className="two-col">
            <ChartCard
              title={bi('Traffic rank (lower number = more visitors)', 'ترتيب الزيارات (الرقم الأقل = زوار أكثر)')}
              help="traffic-rank"
              source={bi('Tranco rank among worldwide sites (#1 = top).', 'ترتيب Tranco بين مواقع العالم (\u2066#1\u2069 = الأول).')}
              insight={localizeRankInsight(report.ranks, lang)}
            >
              {report.ranks.length >= 2 ? (
                <LineChart
                  invert
                  ariaLabel={bi('Tranco traffic rank over time', 'ترتيب زيارات Tranco مع الوقت')}
                  data={report.ranks.map((r) => ({ label: r.date.slice(5), value: r.rank }))}
                />
              ) : (
                <p className="muted">
                  {report.ranks.length === 1
                    ? lang === 'ar'
                      ? <>قراءة واحدة حتى الآن: <bdi dir="ltr">#{report.ranks[0].rank.toLocaleString('en')}</bdi>. يحتاج المخطط إلى يوم ثانٍ.</>
                      : `One reading so far: #${report.ranks[0].rank.toLocaleString('en')}. The chart needs a second day.`
                    : bi(
                        'Not in the top 1 million sites yet. Track daily to follow its products and launches.',
                        'ليس ضمن أفضل مليون موقع بعد. تابعه يوميًا لمراقبة منتجاته وإطلاقاته.',
                      )}
                </p>
              )}
            </ChartCard>
            <ChartCard
              title={bi('Products launched per month', 'المنتجات المُطلَقة شهريًا')}
              help="launches"
              source={
                lang === 'ar'
                  ? `تواريخ الإضافة خلال آخر 12 شهرًا${report.productsAvailable ? `: ${report.launchesByMonth.reduce((sum, m) => sum + m.count, 0)} منتج` : ''}.`
                  : `Created dates over the last 12 months${report.productsAvailable ? `: ${report.launchesByMonth.reduce((sum, m) => sum + m.count, 0)} products` : ''}.`
              }
              insight={report.productsAvailable ? localizeLaunchInsight(report.launchesByMonth, lang) : null}
            >
              {report.productsAvailable ? (
                <BarChart
                  ariaLabel={bi('Products launched per month', 'المنتجات المُطلَقة شهريًا')}
                  data={report.launchesByMonth.map((m) => ({
                    label: lang === 'ar' ? formatShortMonth(m.month, 'ar') : shortMonth(m.month),
                    value: m.count,
                  }))}
                />
              ) : (
                <p className="muted">{bi('Not available for this store.', 'غير متاح لهذا المتجر.')}</p>
              )}
            </ChartCard>
          </div>

          <div className="two-col">
            <ReviewsCard report={report} />
            <section className="panel">
              <Heading level={2} help="shop-ads">{bi('Their ads', 'إعلاناتهم')}</Heading>
              <p className="muted">
                {bi(
                  'Opens each free ad library, already searched for this brand.',
                  'يفتح كل مكتبة إعلانات مجانية مع بحث جاهز عن هذا البراند.',
                )}
              </p>
              <AdLibraryButtons links={links} />
              <Socials report={report} />
            </section>
          </div>
        </>
      )}

      {section === 'offers' && (
        <>
          <OffersPanel key={report.domain} report={report} onUpdated={updateResult} />
          <MarginsPanel key={`margins-${report.domain}`} report={report} />
        </>
      )}

      {section === 'policies' && (
        <>
          <PoliciesPanel key={report.domain} report={report} onUpdated={updateResult} />
          <FunnelsPanel key={`funnels-${report.domain}`} report={report} onUpdated={updateResult} />
        </>
      )}

      {section === 'history' && (
        <>
          {report.previousCheckAt && <Changes report={report} />}
          <HistoryPanel key={report.domain} domain={report.domain} />
          {report.tech.length > 0 && <TechPanel tech={report.tech} />}
          <StoreDetails report={report} />
        </>
      )}

      {section === 'products' && !report.productsAvailable && (
        <section className="panel">
          <p className="muted">{bi('This store hides its product list.', 'هذا المتجر يخفي قائمة منتجاته.')}</p>
        </section>
      )}
      {section === 'products' && report.productsAvailable && (
        <>
          <StatTiles report={report} />
          <Products
            report={report}
            onHero={(id) => updateReport(api.setHero(domain, id))}
            onSave={(p) =>
              setSaving({
                folderIds: [],
                niche: null,
                prefill: {
                  type: 'product',
                  title: p.title,
                  url: p.url,
                  imageUrl: p.imageUrl,
                  details: {
                    shopDomain: report.domain,
                    price: p.price ?? undefined,
                    currency: report.currency ?? undefined,
                  },
                },
              })
            }
          />
        </>
      )}

      {saving && (
        <ItemEditor
          item={null}
          defaults={saving}
          folders={folders}
          onClose={() => setSaving(null)}
          onSaved={() => {
            setSaving(null);
            onFoldersChanged();
          }}
        />
      )}
    </main>
  );
}

function BackLink() {
  const { bi } = useI18n();
  return (
    <button type="button" className="btn ghost back" onClick={() => navigate({ view: 'search' })}>
      <span className="dir-flip" aria-hidden="true">←</span>
      <span>{bi('Search', 'البحث')}</span>
    </button>
  );
}

function Socials({ report }: { report: ShopReport }) {
  const { bi } = useI18n();
  const entries = Object.entries(report.socials) as [string, string][];
  if (!entries.length) return null;
  const labels: Record<string, string> = {
    facebook: 'Facebook',
    instagram: 'Instagram',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    pinterest: 'Pinterest',
  };
  return (
    <div className="socials">
      <span className="muted small">{bi('Their profiles:', 'حساباتهم:')}</span>
      {entries.map(([key, url]) => {
        const safeUrl = safeHttpUrl(url);
        if (!safeUrl) return null;
        return (
          <a key={key} href={safeUrl} target="_blank" rel="noreferrer noopener" className="chip link-chip">
            {labels[key] ?? key} ↗
          </a>
        );
      })}
    </div>
  );
}

/** Three lines that sum up the reads, each with a way to its tab. */
function HowTheySell({ report, onOpen }: { report: ShopReport; onOpen: (s: ShopSection) => void }) {
  const { lang, bi } = useI18n();
  const p = report.policies?.facts;
  const policyParts = p
    ? [
        p.freeShipping[0] &&
          (lang === 'ar'
            ? `شحن مجاني ${formatFreeShippingAr(p.freeShipping[0].value).replace(/^مجاني /, '')}`
            : `Free shipping ${formatFreeShipping(p.freeShipping[0].value).replace(/^free /, '')}`),
        p.returnDays[0] &&
          (lang === 'ar'
            ? `${formatDaysAr(p.returnDays[0].value)} للإرجاع`
            : `${p.returnDays[0].value} days to return`),
        p.guaranteeDays[0] &&
          (lang === 'ar'
            ? `ضمان ${formatDaysAr(p.guaranteeDays[0].value)}`
            : `${p.guaranteeDays[0].value}-day guarantee`),
      ].filter(Boolean)
    : [];
  const pages = report.funnels?.pages.length ?? 0;
  const rows: { label: string; text: string | null; section: ShopSection }[] = [
    {
      label: bi('Offers', 'العروض'),
      text: report.productsAvailable
        ? report.offers
          ? localizeOfferHeadline(report.offers.headline, lang)
          : null
        : bi('This store hides its product list.', 'هذا المتجر يخفي قائمة منتجاته.'),
      section: 'offers',
    },
    {
      label: bi('Shipping and returns', 'الشحن والإرجاع'),
      text:
        report.policies && report.policies.readAt !== ''
          ? policyParts.join(' · ') || bi('Nothing found on their policy pages.', 'لم يُعثر على شيء في صفحات السياسات.')
          : null,
      section: 'policies',
    },
    {
      label: bi('Landing pages', 'صفحات الهبوط'),
      text:
        report.funnels && report.funnels.readAt !== ''
          ? pages
            ? lang === 'ar'
              ? `تم العثور على ${formatPagesAr(pages)}، غالبًا ما تكون مخفية عن القائمة`
              : `${pages} page${pages === 1 ? '' : 's'} found, often hidden from the menu`
            : bi('None found.', 'لم يُعثر على شيء.')
          : null,
      section: 'policies',
    },
  ];
  return (
    <section className="panel">
      <Heading level={2} help="how-they-sell">{bi('How they sell', 'كيف يبيعون')}</Heading>
      <dl className="sell-list">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd className={r.text === null ? 'muted' : ''}>{r.text ?? bi('Not read yet', 'لم تُقرأ بعد')}</dd>
            <button
              type="button"
              className="link-button"
              aria-label={lang === 'ar' ? `فتح ${r.label}` : `Open ${r.label}`}
              onClick={() => onOpen(r.section)}
            >
              {bi('Open', 'فتح')}
            </button>
          </div>
        ))}
      </dl>
    </section>
  );
}

function StoreDetails({ report }: { report: ShopReport }) {
  const { lang, bi } = useI18n();
  const arAge = lang === 'ar' ? localizeAgeLabel(report.age, new Date(), 'ar') : null;
  const whenPrev = report.previousCheckAt ? (lang === 'ar' ? formatRelativeTime(report.previousCheckAt, 'ar') : timeAgo(report.previousCheckAt)) : '';
  return (
    <section className="panel">
      <Heading level={2} help="store-age">{bi('Store details', 'تفاصيل المتجر')}</Heading>
      {report.description && <p>{report.description}</p>}
      <p className="muted">
        {lang === 'ar' ? (
          arAge && (
            <span className={`age-badge ${arAge.tone}`} title={`المصدر: ${arAge.source}`}>
              {arAge.text}
            </span>
          )
        ) : (
          <AgeBadge age={report.age} />
        )}{' '}
        {report.theme && (lang === 'ar' ? <>القالب: <bdi>{report.theme}</bdi>. </> : `Theme: ${report.theme}. `)}
        {report.bestSellersRead &&
          (report.bestSellers
            ? lang === 'ar'
              ? <>قائمة الأكثر مبيعًا: <bdi>{report.bestSellers.title}</bdi> ({report.bestSellers.size} منتج). </>
              : `Best-seller list: ${report.bestSellers.title} (${report.bestSellers.size} products). `
            : bi('No best-seller list on this store. ', 'لا توجد قائمة أكثر مبيعًا في هذا المتجر. '))}
        {report.previousCheckAt && (lang === 'ar' ? `الفحص السابق: ${whenPrev}.` : `Previous check: ${whenPrev}.`)}
      </p>
    </section>
  );
}

function StatTiles({ report }: { report: ShopReport }) {
  const { lang, bi } = useI18n();
  const s = report.stats;
  const money = (n: number | null) => (n === null ? '—' : formatPrice(n, report.currency));
  const tiles: { label: string; value: string; hint?: string; ltr?: boolean }[] = [
    {
      label: bi('Price range', 'نطاق الأسعار'),
      value: s.minPrice === null ? '—' : `${money(s.minPrice)} – ${money(s.maxPrice)}`,
      ltr: s.minPrice !== null,
    },
    { label: bi('Typical price', 'السعر المعتاد'), value: money(s.medianPrice), ltr: s.medianPrice !== null },
    { label: bi('Products', 'المنتجات'), value: `${s.productCount}${report.productsTruncated ? '+' : ''}`, ltr: report.productsTruncated },
    { label: bi('New in 30 days', 'جديد خلال 30 يومًا'), value: String(s.newLast30d) },
    { label: bi('New in 90 days', 'جديد خلال 90 يومًا'), value: String(s.newLast90d) },
    {
      label: bi('On sale', 'عليها خصم'),
      value: formatPercent(s.onSaleShare),
      hint: bi(
        "Products shown with a 'was' price: the store's own 'was' price — often inflated",
        'منتجات معروضة مع سعر قبل الخصم: وهو سعر يضعه المتجر نفسه وغالبًا ما يكون مبالغًا فيه',
      ),
    },
    { label: bi('In stock', 'متوفر في المخزون'), value: formatPercent(s.inStockShare) },
  ];
  return (
    <section className="panel">
      <Heading level={2} help="stat-tiles">{bi('Key numbers', 'الأرقام الرئيسية')}</Heading>
      <div className="key-numbers">
        {tiles.map((t) => (
          <div key={t.label} title={t.hint}>
            <span className="tile-label">{t.label}</span>
            <span className="tile-value">{t.ltr && lang === 'ar' ? <bdi dir="ltr">{t.value}</bdi> : t.value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const CHANGE_LABELS = {
  new: 'New',
  removed: 'Removed',
  price: 'Price',
  app_added: 'App added',
  app_removed: 'App removed',
  offer_change: 'Offer',
  policy_change: 'Policy',
  funnel_change: 'Funnel',
} as const;

function Changes({ report }: { report: ShopReport }) {
  const { lang, bi } = useI18n();
  const money = (n: number | null | undefined) => (n === null || n === undefined ? '—' : formatPrice(n, report.currency));
  const sorted = useMemo(() => sortChanges(report.changes), [report.changes]);
  const { shown, button } = useShowAll(sorted);
  const changeLabels = lang === 'ar' ? CHANGE_LABEL_AR : CHANGE_LABELS;
  return (
    <section className="panel">
      <Heading level={2} help="changes">{bi('Changes since the previous check', 'التغييرات منذ الفحص السابق')}</Heading>
      {report.changes.length === 0 ? (
        <p className="muted">
          {bi(
            'No new, removed or re-priced products, and no app changes.',
            'لا توجد منتجات جديدة أو محذوفة أو تغيّرت أسعارها، ولا تغييرات في التطبيقات.',
          )}
        </p>
      ) : (
        <ul className="changes">
          {shown.map((c) => {
            const changeHref = safeHttpUrl(c.url);
            return (
            <li key={`${c.kind}-${c.productId}`}>
              <span className={`change-kind ${c.kind}`}>{changeLabels[c.kind]}</span>
              {changeHref ? (
                <a href={changeHref} target="_blank" rel="noreferrer noopener">
                  {lang === 'ar' ? <bdi>{c.title}</bdi> : c.title}
                </a>
              ) : (
                lang === 'ar' ? <bdi>{c.title}</bdi> : c.title
              )}
              {c.kind === 'price' && (
                <span className="muted">
                  <bdi dir="ltr">{money(c.oldPrice)} → <strong>{money(c.newPrice)}</strong></bdi>
                </span>
              )}
              {c.kind === 'new' && <span className="muted"><bdi dir="ltr">{money(c.newPrice)}</bdi></span>}
              {c.detail && <span className="muted">{localizeChangeDetail(c.detail, lang)}</span>}
            </li>
            );
          })}
        </ul>
      )}
      {button}
    </section>
  );
}

const CATEGORY_ORDER: TechCategory[] = [
  'Ad pixel',
  'Subscriptions',
  'Bundles & upsells',
  'Reviews',
  'Email & SMS',
  'Page builder',
  'A/B testing',
  'Analytics & attribution',
  'Affiliate',
  'Pop-ups',
  'Support',
  'Payments',
];

function TechPanel({ tech }: { tech: TechHit[] }) {
  const { lang, bi } = useI18n();
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    names: tech.filter((t) => t.category === category).map((t) => t.name),
  })).filter((g) => g.names.length);
  return (
    <section className="panel">
      <Heading level={2} help="tech">{bi('Apps and ad trackers', 'التطبيقات وأدوات تتبّع الإعلانات')}</Heading>
      <dl className="tech">
        {groups.map((g) => (
          <div key={g.category}>
            <dt>{lang === 'ar' ? TECH_CATEGORY_AR[g.category] : g.category}</dt>
            <dd>
              {g.names.map((n) => (
                <span key={n} className="chip">
                  {n}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="muted small">
        {bi(
          'Detected from the homepage code; apps that only load on other pages may be missing.',
          'مكتشفة من كود الصفحة الرئيسية؛ قد لا تظهر التطبيقات التي تعمل في صفحات أخرى فقط.',
        )}
      </p>
    </section>
  );
}

function Products({
  report,
  onSave,
  onHero,
}: {
  report: ShopReport;
  onSave: (p: ShopProduct) => void;
  onHero: (productId: string) => void;
}) {
  const { lang, bi } = useI18n();
  const [sort, setSort] = useState<ProductSort>('newest');
  // Filters are about this one store, so they start fresh on each shop page.
  const [filter, setFilterState] = useState<ProductFilter>({});
  const [shown, setShown] = useState(FIRST_PRODUCTS);
  // What is typed in the price boxes, so "12." stays as typed until the number is complete.
  const [priceText, setPriceText] = useState({ from: '', to: '' });
  const now = Date.now();
  const setFilter = (patch: Partial<ProductFilter>) => {
    setFilterState((f) => ({ ...f, ...patch }));
    setShown(FIRST_PRODUCTS);
  };
  const types = useMemo(() => productTypes(report.products), [report.products]);
  const brands = useMemo(() => vendors(report.products), [report.products]);
  const hasOffers = (report.offers?.products.length ?? 0) > 0;
  const active = Object.values(filter).some((v) => v !== undefined && v !== '' && v !== false);
  const numberOrUndefined = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

  const { list, leftOut } = useMemo(() => {
    const res = filterProducts(report.products, report.offers?.products ?? null, filter, new Date());
    const matching = res.products;
    const price = (p: ShopProduct) => p.price ?? -1;
    const created = (p: ShopProduct) => (p.createdAt ? Date.parse(p.createdAt) : 0);
    const sorted = [...matching];
    if (sort === 'newest') sorted.sort((a, b) => created(b) - created(a));
    if (sort === 'price-desc') sorted.sort((a, b) => price(b) - price(a));
    if (sort === 'price-asc') sorted.sort((a, b) => price(a) - price(b));
    if (sort === 'sale') sorted.sort((a, b) => Number(b.compareAtPrice !== null) - Number(a.compareAtPrice !== null));
    return { list: sorted, leftOut: res.leftOut };
  }, [report.products, report.offers, sort, filter]);

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="products">{bi(`Products (${report.products.length})`, `المنتجات (${report.products.length})`)}</Heading>
        <div className="toolbar-row">
          <input
            className="search small-search"
            type="search"
            placeholder={bi('Filter products…', 'تصفية المنتجات…')}
            value={filter.q ?? ''}
            onChange={(e) => setFilter({ q: e.target.value || undefined })}
            aria-label={bi('Filter products', 'تصفية المنتجات')}
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as ProductSort)} aria-label={bi('Sort products', 'ترتيب المنتجات')}>
            <option value="newest">{bi('Newest first', 'الأحدث أولًا')}</option>
            <option value="price-desc">{bi('Price: high to low', 'السعر: من الأعلى إلى الأقل')}</option>
            <option value="price-asc">{bi('Price: low to high', 'السعر: من الأقل إلى الأعلى')}</option>
            <option value="sale">{bi('On sale first', 'العروض والخصومات أولًا')}</option>
          </select>
        </div>
      </div>
      <div className="filter-bar">
        <input
          className="price-input"
          inputMode="decimal"
          placeholder={bi('Price from', 'السعر من')}
          aria-label={bi('Price from', 'السعر من')}
          value={priceText.from}
          onChange={(e) => {
            setPriceText({ ...priceText, from: e.target.value });
            setFilter({ priceFrom: numberOrUndefined(e.target.value) });
          }}
        />
        <input
          className="price-input"
          inputMode="decimal"
          placeholder={bi('Price to', 'السعر إلى')}
          aria-label={bi('Price to', 'السعر إلى')}
          value={priceText.to}
          onChange={(e) => {
            setPriceText({ ...priceText, to: e.target.value });
            setFilter({ priceTo: numberOrUndefined(e.target.value) });
          }}
        />
        {types.length > 0 && (
          <select value={filter.type ?? ''} onChange={(e) => setFilter({ type: e.target.value || undefined })} aria-label={bi('Product type', 'نوع المنتج')}>
            <option value="">{bi('Any product type', 'أي نوع منتج')}</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        {brands.length > 1 && (
          <select value={filter.vendor ?? ''} onChange={(e) => setFilter({ vendor: e.target.value || undefined })} aria-label={bi('Brand', 'العلامة التجارية')}>
            <option value="">{bi('Any brand', 'أي علامة تجارية')}</option>
            {brands.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        )}
        <select
          value={filter.launched ?? ''}
          onChange={(e) => setFilter({ launched: e.target.value ? (Number(e.target.value) as 30 | 90) : undefined })}
          aria-label={bi('Launched', 'تاريخ الإطلاق')}
        >
          <option value="">{bi('Any launch date', 'أي تاريخ إطلاق')}</option>
          <option value="30">{bi('Launched in the last 30 days', 'أُطلق خلال آخر 30 يومًا')}</option>
          <option value="90">{bi('Launched in the last 90 days', 'أُطلق خلال آخر 90 يومًا')}</option>
        </select>
        {(
          [
            ['inStock', bi('In stock only', 'المتوفر فقط'), true],
            ['onSale', bi('On sale only', 'عليها خصم فقط'), true],
            ['bundle', bi('With bundle', 'بها باقة'), hasOffers],
            ['subscription', bi('With subscription', 'بها اشتراك'), hasOffers],
          ] as const
        )
          .filter(([, , show]) => show)
          .map(([key, label]) => (
            <label key={key} className="check">
              <input type="checkbox" checked={!!filter[key]} onChange={(e) => setFilter({ [key]: e.target.checked || undefined })} />
              {label}
            </label>
          ))}
        {active && (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              setFilterState({});
              setPriceText({ from: '', to: '' });
            }}
          >
            {bi('Clear filters', 'مسح الفلاتر')}
          </button>
        )}
      </div>
      {active && (
        <p className="muted small">
          {lang === 'ar'
            ? `معروض ${list.length} من ${report.products.length} منتج`
            : `Showing ${list.length} of ${report.products.length} products`}
          {leftOut
            .map((l) =>
              lang === 'ar'
                ? ` · (استُبعد ${l.count}: ${localizeFilterLeftOutReason(l.reason, 'ar')})`
                : ` · (${l.count} left out: ${l.reason})`,
            )
            .join('')}
        </p>
      )}
      {list.length === 0 ? (
        <p className="muted">{bi('No products match.', 'لا توجد منتجات مطابقة.')}</p>
      ) : (
        <div className="product-grid">
          {list.slice(0, shown).map((p) => {
            const isNew = p.createdAt !== null && now - Date.parse(p.createdAt) <= 30 * DAY_MS;
            const productHref = safeHttpUrl(p.url);
            const productImg = safeImageUrl(p.imageUrl);
            return (
              <article key={p.id} className="product">
                {productHref ? (
                  <a href={productHref} target="_blank" rel="noreferrer noopener" className="product-media">
                    {productImg ? <img src={productImg} alt="" loading="lazy" /> : <span>{bi('No image', 'لا توجد صورة')}</span>}
                    {isNew && <span className="badge">{bi('New', 'جديد')}</span>}
                    {!p.available && <span className="badge soldout">{bi('Sold out', 'نفد')}</span>}
                  </a>
                ) : (
                  <div className="product-media">
                    {productImg ? <img src={productImg} alt="" loading="lazy" /> : <span>{bi('No image', 'لا توجد صورة')}</span>}
                    {isNew && <span className="badge">{bi('New', 'جديد')}</span>}
                    {!p.available && <span className="badge soldout">{bi('Sold out', 'نفد')}</span>}
                  </div>
                )}
                <div className="product-body">
                  {productHref ? (
                    <a href={productHref} target="_blank" rel="noreferrer noopener" className="product-title">
                      {lang === 'ar' ? <bdi>{p.title}</bdi> : p.title}
                    </a>
                  ) : (
                    <span className="product-title">
                      {lang === 'ar' ? <bdi>{p.title}</bdi> : p.title}
                    </span>
                  )}
                  {report.bestSellers?.positions[p.id] && (
                    <span
                      className="best-badge"
                      title={
                        lang === 'ar'
                          ? `ضمن قائمة «${report.bestSellers.title}» الخاصة بالمتجر`
                          : `On the store's own "${report.bestSellers.title}" list`
                      }
                    >
                      {lang === 'ar'
                        ? <>الأكثر مبيعًا <bdi dir="ltr">#{report.bestSellers.positions[p.id]}</bdi> في <bdi>{report.bestSellers.title}</bdi></>
                        : `Best seller #${report.bestSellers.positions[p.id]} in ${report.bestSellers.title}`}
                    </span>
                  )}
                  <ClaimFlags text={p.title} health={nicheHealthChecks(report.niche)} />
                  <div className="product-price">
                    {p.price !== null ? <bdi dir="ltr">{formatPrice(p.price, report.currency)}</bdi> : '—'}
                    {p.compareAtPrice !== null && (
                      <s
                        className="muted"
                        title={bi(
                          "the store's own 'was' price — often inflated",
                          'سعر ما قبل الخصم كما يضعه المتجر نفسه — غالبًا ما يكون مبالغًا فيه',
                        )}
                      >
                        <bdi dir="ltr">{formatPrice(p.compareAtPrice, report.currency)}</bdi>
                      </s>
                    )}
                  </div>
                  <div className="product-foot">
                    <span className="muted small">
                      {p.createdAt && (
                        <>
                          {bi('Added', 'أُضيف')}{' '}
                          <bdi dir="ltr">
                            <time dateTime={p.createdAt} className="nowrap-date">
                              {new Date(p.createdAt).toLocaleDateString('en-GB')}
                            </time>
                          </bdi>
                        </>
                      )}
                    </span>
                    <span className="product-actions">
                      {report.scorecard.hero?.id === p.id ? (
                        <span
                          className="hero-badge"
                          title={bi('The score looks at this product', 'يعتمد التقييم على هذا المنتج')}
                        >
                          {bi('Main product', 'المنتج الرئيسي')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() => onHero(p.id)}
                          title={bi('The score will look at this product instead', 'سيعتمد التقييم على هذا المنتج بدلًا من الحالي')}
                        >
                          {bi('Make main product', 'تعيين كمنتج رئيسي')}
                        </button>
                      )}
                      <TeardownButton url={p.url} />
                      <button type="button" className="btn ghost small" onClick={() => onSave(p)}>
                        {bi('Save', 'حفظ')}
                      </button>
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {shown < list.length && (
        <button type="button" className="btn show-more" onClick={() => setShown((n) => n + PAGE_SIZE)}>
          {lang === 'ar'
            ? `عرض المزيد (متبقي ${list.length - shown})`
            : `Show more (${list.length - shown} left)`}
        </button>
      )}
    </section>
  );
}
