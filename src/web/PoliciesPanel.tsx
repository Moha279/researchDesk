import { useEffect, useRef, useState } from 'react';
import { Heading } from './Help.tsx';
import { api } from './api.ts';
import { timeAgo } from './format.ts';
import { safeHttpUrl } from './url.ts';
import { useI18n } from './i18n.tsx';
import { formatRelativeTime } from '../shared/i18n.ts';
import {
  formatDaysAr,
  formatDeliveryAr,
  formatFreeShippingAr,
  formatReturnShippingAr,
  localizePolicyComparisonValue,
  POLICY_COMPARE_LABEL_AR,
  POLICY_NOT_FOUND_AR,
  POLICY_PAGE_NAME_AR,
} from '../shared/shop-ar.ts';
import {
  formatDelivery,
  formatFreeShipping,
  formatReturnShipping,
  NOT_FOUND,
  POLICY_MARKETS,
  type PolicyComparisonLine,
  type PolicyField,
  type PolicySource,
  type PolicyValue,
} from '../shared/policies.ts';
import type { LookupResult, ShopReport } from '../shared/shop.ts';

type ShopResult = Extract<LookupResult, { kind: 'shop' }>;

const PAGE_NAMES: Record<string, string> = { shipping: 'shipping policy', returns: 'returns policy', terms: 'terms', home: 'homepage' };
const COMPARE_LABEL: Record<PolicyComparisonLine['fact'], string> = {
  freeShipping: 'Free shipping',
  returnDays: 'Return window',
  guaranteeDays: 'Guarantee',
};

/** The sentence a value came from, with a link to its page. */
function Source({ sentence, url, lang }: PolicySource & { lang: 'en' | 'ar' }) {
  const safeUrl = safeHttpUrl(url);
  return (
    <div className="policy-source muted small">
      <bdi dir="ltr">“{sentence}”</bdi>
      {safeUrl && (
        <>
          {' '}
          <a href={safeUrl} target="_blank" rel="noreferrer noopener">
            {lang === 'ar' ? 'الصفحة ↗' : 'page ↗'}
          </a>
        </>
      )}
    </div>
  );
}

interface CardItem {
  text: string;
  market?: string | null;
  source?: PolicySource;
}

function PolicyKpiCard({
  label,
  items,
  disagree,
  emptyText,
  hint,
  showQuotes,
  isOpen,
  onToggle,
  lang,
}: {
  label: string;
  items: CardItem[];
  disagree?: boolean;
  emptyText?: string;
  hint?: string;
  showQuotes: boolean;
  isOpen: boolean;
  onToggle: () => void;
  lang: 'en' | 'ar';
}) {
  const hasValue = items.length > 0;
  const sources = items.map((i) => i.source).filter((s): s is PolicySource => !!s);
  const expanded = showQuotes || isOpen;
  const fallbackEmpty = emptyText ?? (lang === 'ar' ? POLICY_NOT_FOUND_AR : NOT_FOUND);

  return (
    <div className={`policy-card ${hasValue ? 'found' : 'empty'} ${disagree ? 'disagree' : ''}`}>
      <div className="policy-card-head">
        <span className="policy-card-label">
          <span className={`policy-dot ${hasValue ? 'found' : 'missing'}`} aria-hidden="true" />
          {label}
        </span>
        {disagree && <span className="claim amber">{lang === 'ar' ? 'تعارض بين الصفحات' : 'Pages disagree'}</span>}
      </div>

      <div className="policy-card-body">
        {!hasValue ? (
          <span className="muted policy-card-empty">{fallbackEmpty}</span>
        ) : (
          items.map((item, i) => (
            <div key={i} className="policy-card-value">
              {item.market && <span className="offer-badge">{item.market}</span>}
              <strong>{item.text}</strong>
            </div>
          ))
        )}
        {hint && <div className="muted small">{hint}</div>}
      </div>

      {sources.length > 0 && (
        <div className="policy-card-foot">
          <button type="button" className="link-button muted small" aria-expanded={expanded} onClick={onToggle}>
            {expanded
              ? lang === 'ar' ? 'إخفاء ▴' : 'Hide ▴'
              : lang === 'ar' ? `عرض الاقتباس (${sources.length}) ▾` : `See quote (${sources.length}) ▾`}
          </button>
          {expanded && (
            <div className="policy-quotes-box">
              {sources.map((s, idx) => (
                <Source key={idx} {...s} lang={lang} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function toItems<T>(values: PolicyValue<T>[], show: (v: T) => string): CardItem[] {
  return values.map((v) => ({ text: show(v.value), market: v.market, source: v.source }));
}

export function PoliciesPanel({ report, onUpdated }: { report: ShopReport; onUpdated: (r: ShopResult) => void }) {
  const { lang, bi } = useI18n();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<PolicyComparisonLine[]>([]);
  const [showQuotes, setShowQuotes] = useState(false);
  const [openCard, setOpenCard] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const domainRef = useRef(report.domain);
  domainRef.current = report.domain;
  const p = report.policies;
  const hasRead = !!p && p.readAt !== '';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!hasRead) {
      setPeers([]);
      return;
    }
    let cancelled = false;
    api
      .policyPeers(report.domain)
      .then((res) => {
        if (!cancelled) setPeers(res.lines);
      })
      .catch(() => {
        if (!cancelled) setPeers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [report.domain, hasRead, p?.readAt]);

  const read = async () => {
    const targetDomain = report.domain;
    setReading(true);
    setError(null);
    try {
      const res = await api.readPolicies(targetDomain);
      if (mountedRef.current && domainRef.current === targetDomain && res.kind === 'shop') onUpdated(res);
    } catch (e) {
      if (mountedRef.current && domainRef.current === targetDomain) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current && domainRef.current === targetDomain) setReading(false);
    }
  };

  const f = p?.facts;
  const dis = (field: PolicyField) => !!f?.disagree.includes(field);
  const toggleCard = (key: string) => setOpenCard((cur) => (cur === key ? null : key));

  const welcomeItems: CardItem[] = !f
    ? []
    : f.welcome.kind === 'offer'
      ? [{ text: f.welcome.text, source: f.welcome.source }]
      : f.welcome.kind === 'app'
        ? [
            {
              text:
                lang === 'ar'
                  ? `تطبيق نافذة منبثقة (${f.welcome.apps.join(', ')})`
                  : `Pop-up app (${f.welcome.apps.join(', ')})`,
            },
          ]
        : [];
  const welcomeHint =
    f?.welcome.kind === 'app'
      ? bi('Offer loads inside the browser pop-up.', 'يظهر العرض داخل النافذة المنبثقة في المتصفح.')
      : undefined;
  const pageNames = lang === 'ar' ? POLICY_PAGE_NAME_AR : PAGE_NAMES;
  const compareLabels = lang === 'ar' ? POLICY_COMPARE_LABEL_AR : COMPARE_LABEL;
  const whenRead = (iso: string) => (lang === 'ar' ? formatRelativeTime(iso, 'ar') : timeAgo(iso));

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="policies">{bi('Shipping, returns and guarantee', 'الشحن والإرجاع والضمان')}</Heading>
        <div className="toolbar-row">
          {hasRead && f && (
            <button
              type="button"
              aria-pressed={showQuotes}
              className={`chip-toggle ${showQuotes ? 'on' : ''}`}
              onClick={() => setShowQuotes((v) => !v)}
            >
              {showQuotes
                ? bi('Hide all quotes', 'إخفاء كل الاقتباسات')
                : bi('Show all quotes', 'عرض كل الاقتباسات')}
            </button>
          )}
          <button type="button" className="btn" onClick={read} disabled={reading}>
            {reading
              ? bi('Reading up to 5 pages…', 'جارٍ قراءة حتى 5 صفحات…')
              : hasRead
                ? bi('Read again', 'إعادة القراءة')
                : bi('Read policies', 'قراءة السياسات')}
          </button>
        </div>
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!p && !reading && (
        <p className="muted">
          {bi(
            'Reads their shipping and return rules, guarantee, the countries they ship to and the welcome offer.',
            'يقرأ قواعد الشحن والإرجاع والضمان والدول التي يشحنون إليها وعرض الترحيب.',
          )}
        </p>
      )}
      {p && !hasRead && (
        <>
          {p.lastError && <p className="backup-error">{p.lastError}</p>}
          <p className="muted small">{bi('Not read yet.', 'لم تُقرأ بعد.')}</p>
        </>
      )}

      {hasRead && p && f && (
        <>
          {p.lastError && <p className="backup-error">{p.lastError}</p>}
          <div className="policy-grid">
            <PolicyKpiCard
              label={bi('Free shipping', 'الشحن المجاني')}
              items={toItems(f.freeShipping, lang === 'ar' ? formatFreeShippingAr : formatFreeShipping)}
              disagree={dis('freeShipping')}
              showQuotes={showQuotes}
              isOpen={openCard === 'freeShipping'}
              onToggle={() => toggleCard('freeShipping')}
              lang={lang}
            />
            <PolicyKpiCard
              label={bi('Delivery speed', 'مدة التوصيل')}
              items={toItems(f.delivery, lang === 'ar' ? formatDeliveryAr : formatDelivery)}
              disagree={dis('delivery')}
              showQuotes={showQuotes}
              isOpen={openCard === 'delivery'}
              onToggle={() => toggleCard('delivery')}
              lang={lang}
            />
            <PolicyKpiCard
              label={bi('Return window', 'مدة الإرجاع')}
              items={toItems(f.returnDays, (d) => (lang === 'ar' ? formatDaysAr(d) : `${d} days`))}
              disagree={dis('returnDays')}
              showQuotes={showQuotes}
              isOpen={openCard === 'returnDays'}
              onToggle={() => toggleCard('returnDays')}
              lang={lang}
            />
            <PolicyKpiCard
              label={bi('Return shipping', 'شحن الإرجاع')}
              items={toItems(f.returnShipping, lang === 'ar' ? formatReturnShippingAr : formatReturnShipping)}
              disagree={dis('returnShipping')}
              showQuotes={showQuotes}
              isOpen={openCard === 'returnShipping'}
              onToggle={() => toggleCard('returnShipping')}
              lang={lang}
            />
            <PolicyKpiCard
              label={bi('Guarantee', 'الضمان')}
              items={toItems(f.guaranteeDays, (d) => (lang === 'ar' ? formatDaysAr(d) : `${d} days`))}
              disagree={dis('guaranteeDays')}
              showQuotes={showQuotes}
              isOpen={openCard === 'guaranteeDays'}
              onToggle={() => toggleCard('guaranteeDays')}
              lang={lang}
            />
            <PolicyKpiCard
              label={bi('Welcome offer', 'عرض الترحيب')}
              items={welcomeItems}
              emptyText={bi('None on the homepage', 'لا يوجد في الصفحة الرئيسية')}
              hint={welcomeHint}
              showQuotes={showQuotes}
              isOpen={openCard === 'welcome'}
              onToggle={() => toggleCard('welcome')}
              lang={lang}
            />
          </div>

          <div className="ships-row">
            <span className="muted small">{bi('Ships to:', 'يشحن إلى:')}</span>
            <div className="ships-to">
              {POLICY_MARKETS.map((m) => {
                const s = f.shipsTo[m];
                return (
                  <span
                    key={m}
                    className={`ship ship-${s.status}`}
                    title={s.source ? `“${s.source.sentence}”` : bi('Not said on these pages', 'غير مذكور في هذه الصفحات')}
                  >
                    {m} {s.status === 'yes' ? '✓' : s.status === 'no' ? '✗' : '?'}
                  </span>
                );
              })}
            </div>
          </div>

          {peers.length > 0 && (
            <div className="peer-cards">
              {peers.map((l) => (
                <div key={l.fact} className="peer-card">
                  <div className="peer-card-label">{compareLabels[l.fact]}</div>
                  <div className="peer-pills">
                    <span className="chip">{bi('You:', 'أنت:')} <strong>{localizePolicyComparisonValue(l.mine, lang)}</strong></span>
                    {l.thisShop && (
                      <span className="chip">{bi('Shop:', 'المتجر:')} <strong>{localizePolicyComparisonValue(l.thisShop, lang)}</strong></span>
                    )}
                    <span className="chip">
                      {bi('Middle of the niche:', 'وسيط النيتش:')} <strong>{localizePolicyComparisonValue(l.middle, lang)}</strong> ({l.stores})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <p className="muted small">
            {lang === 'ar'
              ? `قُرئت ${whenRead(p.readAt)}: ${p.pages.filter((x) => x.ok).map((x) => pageNames[x.kind] ?? x.kind).join('، ') || 'لا توجد صفحات'}.`
              : `Read ${whenRead(p.readAt)}: ${p.pages.filter((x) => x.ok).map((x) => pageNames[x.kind] ?? x.kind).join(', ') || 'no pages'}.`}
          </p>
        </>
      )}
    </section>
  );
}
