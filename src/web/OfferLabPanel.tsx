import { useMemo, useState } from 'react';
import { LineChart } from './charts.tsx';
import { CopyButton } from './CopyButton.tsx';
import { Heading } from './Help.tsx';
import { MoreMenu } from './MoreMenu.tsx';
import { Advanced } from './Advanced.tsx';
import { NumberInput } from './NumberInput.tsx';
import { useI18n } from './i18n.tsx';
import { useRemembered } from './remembered.ts';
import {
  buildCustomOfferOptions,
  calculateMargins,
  evaluateMarginGuardrails,
  formatOfferPlanMarkdown,
  OFFER_PRESETS,
  offerLabPrompt,
  sameOfferPreset,
  simulateAdCpa,
  type CustomOfferInput,
  type OfferPreset,
} from '../shared/margins.ts';
import {
  localizeMarginInsight,
  localizeOfferAdvice,
  localizeOfferOptionLabel,
  localizeOfferRecommendation,
  localizeRetentionReading,
  ltr,
  MRR_PRESET_LABEL_AR,
  OFFER_PRESET_LABEL_AR,
} from '../shared/shop-ar.ts';
import {
  compareRetentionOffers,
  DEFAULT_MRR_INPUT,
  MRR_SCENARIO_PRESETS,
  sameMrrInput,
  simulateMrr24Months,
  type MrrInput,
} from '../shared/mrr.ts';
import {
  restoreMarginState,
  restoreMrrState,
  restoreOfferLabState,
  type MarginState,
  type MrrState,
  type OfferLabState,
} from '../shared/remembered-shapes.ts';

const COST_DEFAULTS: MarginState = { ...OFFER_PRESETS[0]!.costs };

const MRR_DEFAULTS: MrrState = {
  month1NewRevenue: String(DEFAULT_MRR_INPUT.month1NewRevenue),
  aov: String(DEFAULT_MRR_INPUT.aov),
  monthlyGrowthPercent: String(DEFAULT_MRR_INPUT.monthlyGrowthPercent),
  subAdoptionPercent: String(DEFAULT_MRR_INPUT.subAdoptionPercent),
  monthlyChurnPercent: String(DEFAULT_MRR_INPUT.monthlyChurnPercent),
  renewalMarginPercent: String(DEFAULT_MRR_INPUT.renewalMarginPercent),
  adSpendPercent: String(DEFAULT_MRR_INPUT.adSpendPercent),
  adOffInYear2: DEFAULT_MRR_INPUT.adOffFromMonth !== null,
};

const toNum = (s: string | undefined) => {
  if (!s) return 0;
  const n = Number(s);
  return s.trim() === '' || !Number.isFinite(n) || n < 0 ? 0 : n;
};

const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

/** Standalone Step 3 Offer & MRR Profit Lab for designing offer tiers and 24-month compounding pre-launch. */
export function OfferLabPanel() {
  const { lang, bi } = useI18n();
  const [offer, setOffer] = useRemembered<OfferLabState>('offer-lab', OFFER_PRESETS[0]!.offer, restoreOfferLabState);
  const [costs, setCosts] = useRemembered<MarginState>('offer-lab-costs', COST_DEFAULTS, restoreMarginState);
  const [mrr, setMrr] = useRemembered<MrrState>('offer-lab-mrr', MRR_DEFAULTS, restoreMrrState);
  const [showNumbers, setShowNumbers] = useRemembered<boolean>(
    'offer-lab-numbers',
    false,
    (saved, initial) => (typeof saved === 'boolean' ? saved : initial),
  );
  const [subTab, setSubTab] = useState<'tiers' | 'mrr'>('tiers');
  const [targetCpa, setTargetCpa] = useState<number | null>(null);

  const applyPreset = (preset: OfferPreset) => {
    setOffer({ ...preset.offer });
    setCosts({ ...preset.costs });
    setTargetCpa(null);
  };

  const setOfferField = <K extends keyof CustomOfferInput>(key: K, value: CustomOfferInput[K]) =>
    setOffer({ ...offer, [key]: value });
  const setCostNum = (key: keyof MarginState, value: number) => setCosts({ ...costs, [key]: String(value) });
  const setMrrNum = (key: keyof MrrState, value: number) => setMrr({ ...mrr, [key]: String(value) });

  const options = useMemo(() => buildCustomOfferOptions(offer), [offer]);
  const rows = useMemo(
    () =>
      calculateMargins(options, {
        unitCost: toNum(costs.unitCost),
        shippingCost: toNum(costs.shippingCost),
        extraUnitShipping: toNum(costs.extraUnitShipping),
        shippingCharged: toNum(costs.shippingCharged),
        feePercent: toNum(costs.feePercent),
        feeFixed: toNum(costs.feeFixed),
        freeShippingOver: offer.freeShippingOver > 0 ? offer.freeShippingOver : null,
      }),
    [options, costs, offer.freeShippingOver],
  );

  const singlePrice = offer.singlePrice > 0 ? offer.singlePrice : null;
  const subPrice = rows.find((r) => r.kind === 'subscription')?.price ?? singlePrice ?? 34;
  const daysPerUnit = Math.max(1, toNum(costs.daysPerUnit) || 30);
  const insight = useMemo(() => localizeMarginInsight(rows, 'USD', lang), [rows, lang]);
  const sharedAdvice = useMemo(
    () => localizeOfferAdvice(rows, singlePrice, daysPerUnit, lang),
    [rows, singlePrice, daysPerUnit, lang],
  );

  const maxBreakEven = Math.max(...rows.map((r) => r.breakEvenCpa), 20);
  const maxSlider = Math.max(50, Math.ceil(maxBreakEven * 1.4));
  const defaultCpa = Math.max(0, Math.round((rows[0]?.breakEvenCpa ?? 20) * 0.65));
  const activeCpa = targetCpa === null ? defaultCpa : Math.min(maxSlider, Math.max(0, targetCpa));
  const breakEvenPreset = Math.max(0, Math.round(rows[0]?.breakEvenCpa ?? 0));
  const recommendation = useMemo(
    () => localizeOfferRecommendation(rows, activeCpa, singlePrice, 'USD', daysPerUnit, lang),
    [rows, activeCpa, singlePrice, daysPerUnit, lang],
  );

  const applyMrrPreset = (input: MrrInput) =>
    setMrr({
      month1NewRevenue: String(input.month1NewRevenue),
      aov: String(input.aov),
      monthlyGrowthPercent: String(input.monthlyGrowthPercent),
      subAdoptionPercent: String(input.subAdoptionPercent),
      monthlyChurnPercent: String(input.monthlyChurnPercent),
      renewalMarginPercent: String(input.renewalMarginPercent),
      adSpendPercent: String(input.adSpendPercent),
      adOffInYear2: input.adOffFromMonth !== null,
    });

  const mrrInput = useMemo<MrrInput>(
    () => ({
      month1NewRevenue: toNum(mrr.month1NewRevenue),
      aov: Math.max(1, toNum(mrr.aov) || 50),
      monthlyGrowthPercent: toNum(mrr.monthlyGrowthPercent),
      subAdoptionPercent: toNum(mrr.subAdoptionPercent),
      monthlyChurnPercent: toNum(mrr.monthlyChurnPercent),
      renewalMarginPercent: toNum(mrr.renewalMarginPercent),
      adSpendPercent: toNum(mrr.adSpendPercent),
      adOffFromMonth: mrr.adOffInYear2 ? 13 : null,
    }),
    [mrr],
  );
  const mrrSim = useMemo(() => simulateMrr24Months(mrrInput), [mrrInput]);

  const ltvCompare = useMemo(
    () =>
      compareRetentionOffers({
        visitors: 1000,
        monthlyPrice: Math.max(1, subPrice),
        discountCrPercent: 3.0,
        discountRetentionMonths: 2,
        balancedCrPercent: 2.5,
        balancedRetentionMonths: 5,
      }),
    [subPrice],
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <Heading level={2} help="offer-lab">
            {subTab === 'tiers'
              ? bi('Your price and costs', 'سعرك وتكاليفك')
              : bi('Your 24-month plan', 'خطتك لمدة 24 شهرًا')}
          </Heading>
        </div>
        <MoreMenu>
          <CopyButton
            label={bi('Copy plan', 'نسخ الخطة')}
            doneLabel={bi('Copied', 'تم النسخ')}
            text={() =>
              formatOfferPlanMarkdown({
                offer,
                rows,
                daysPerUnit,
                targetCpa: activeCpa,
                mrr: mrrSim,
                adOffInYear2: mrr.adOffInYear2,
                retentionReading: ltvCompare.reading,
              })
            }
          />
          <div className="more-title">
            {bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
          </div>
          <CopyButton
            label={bi('My prices and 24-month plan', 'أسعاري وخطة 24 شهرًا')}
            doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
            title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude.' : undefined}
            text={() =>
              offerLabPrompt({
                offer,
                rows,
                daysPerUnit,
                targetCpa: activeCpa,
                mrr: mrrSim,
              })
            }
          />
        </MoreMenu>
      </div>

      <div className="offer-mode-bar">
        <div className="segmented" role="tablist" aria-label={bi('Offer Lab sections', 'أقسام مختبر العروض')}>
          <button
            id="offer-tab-tiers"
            type="button"
            role="tab"
            aria-selected={subTab === 'tiers'}
            aria-controls="offer-panel-tiers"
            className={subTab === 'tiers' ? 'active' : ''}
            onClick={() => setSubTab('tiers')}
          >
            {bi('Prices and packs', 'الأسعار والباقات')}
          </button>
          <button
            id="offer-tab-mrr"
            type="button"
            role="tab"
            aria-selected={subTab === 'mrr'}
            aria-controls="offer-panel-mrr"
            className={subTab === 'mrr' ? 'active' : ''}
            onClick={() => setSubTab('mrr')}
          >
            {bi('24-month plan', 'خطة 24 شهرًا')}
          </button>
        </div>
      </div>

      {subTab === 'tiers' ? (
        <div id="offer-panel-tiers" role="tabpanel" aria-labelledby="offer-tab-tiers">
          <div className="preset-strip" role="group" aria-label={bi('Starter offer presets', 'نماذج عروض جاهزة')}>
            <span className="muted small">{bi('Examples:', 'أمثلة:')}</span>
            {OFFER_PRESETS.map((p) => {
              const isMatch = sameOfferPreset(offer, costs, p);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={isMatch}
                  className={`chip-toggle ${isMatch ? 'on' : ''}`}
                  onClick={() => applyPreset(p)}
                >
                  {lang === 'ar' ? (OFFER_PRESET_LABEL_AR[p.id] ?? p.label) : p.label}
                </button>
              );
            })}
          </div>
          <div className="margin-inputs offer-core-inputs">
            <label className="margin-field">
              <span className="muted small">{bi('Price for one ($)', 'سعر الوحدة الواحدة ($)')}</span>
              <NumberInput min={1} max={10_000} value={offer.singlePrice} onChange={(v) => setOfferField('singlePrice', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('What one unit costs you ($)', 'تكلفة الوحدة الواحدة عليك ($)')}</span>
              <NumberInput min={0} max={10_000} value={toNum(costs.unitCost)} onChange={(v) => setCostNum('unitCost', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('What you pay to ship it ($)', 'تكلفة الشحن عليك ($)')}</span>
              <NumberInput min={0} max={1_000} value={toNum(costs.shippingCost)} onChange={(v) => setCostNum('shippingCost', v)} />
            </label>
          </div>

          <div className="cpa-simulator">
            <div className="cpa-sim-head">
              <strong>
                {lang === 'ar' ? (
                  <>إذا كلّفك البيع الواحد <bdi dir="ltr">{usd(activeCpa)}</bdi> في الإعلانات</>
                ) : (
                  `If one sale costs you ${usd(activeCpa)} in ads`
                )}
              </strong>
              <div className="cpa-presets">
                {[0, 15, 25, 35].map((val) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={activeCpa === val}
                    className={`chip-toggle ${activeCpa === val ? 'on' : ''}`}
                    onClick={() => setTargetCpa(val)}
                  >
                    <bdi dir="ltr">${val}</bdi>
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={activeCpa === breakEvenPreset}
                  className={`chip-toggle ${activeCpa === breakEvenPreset ? 'on' : ''}`}
                  onClick={() => setTargetCpa(breakEvenPreset)}
                >
                  {lang === 'ar' ? (
                    <>لا ربح ولا خسارة على وحدة واحدة (<bdi dir="ltr">${breakEvenPreset}</bdi>)</>
                  ) : (
                    `No profit, no loss on 1 unit ($${breakEvenPreset})`
                  )}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={maxSlider}
              step={1}
              value={activeCpa}
              onChange={(e) => setTargetCpa(Number(e.target.value))}
              aria-label={bi('Ad cost per sale', 'تكلفة الإعلان لكل بيعة')}
              className="cpa-slider"
            />
          </div>

          <Advanced
            defaults={
              lang === 'ar' ? (
                <>
                  <bdi>{offer.productName.trim() || 'بدون اسم منتج'}</bdi>
                  {` · شحن المشتري ${ltr(usd(toNum(costs.shippingCharged)))} (${offer.freeShippingOver > 0 ? `مجاني فوق ${ltr(`$${offer.freeShippingOver}`)}` : 'كل الطلبات'}) · رسوم الدفع ${ltr(`${toNum(costs.feePercent)}% + ${usd(toNum(costs.feeFixed))}`)} · ${ltr(usd(toNum(costs.extraUnitShipping)))} لكل وحدة إضافية · ${ltr(String(daysPerUnit))} يومًا/وحدة · الخصومات ${ltr(`${offer.subDiscountPercent}% / ${offer.twoPackDiscountPercent}% / ${offer.threePackDiscountPercent}%`)}`}
                </>
              ) : (
                `${offer.productName.trim() || 'No product name'} · buyer shipping ${usd(toNum(costs.shippingCharged))} (${offer.freeShippingOver > 0 ? `free over $${offer.freeShippingOver}` : 'all orders'}) · payment fee ${toNum(costs.feePercent)}% + ${usd(toNum(costs.feeFixed))} · ${usd(toNum(costs.extraUnitShipping))} per extra unit · ${daysPerUnit} days/unit · discounts ${offer.subDiscountPercent}% / ${offer.twoPackDiscountPercent}% / ${offer.threePackDiscountPercent}%`
              )
            }
          >
            <div className="margin-inputs">
              <label className="margin-field wide">
                <span className="muted small">{bi('Product name', 'اسم المنتج')}</span>
                <input type="text" value={offer.productName} maxLength={120} onChange={(e) => setOfferField('productName', e.target.value)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Subscribe discount (%)', 'خصم الاشتراك (%)')}</span>
                <NumberInput min={0} max={95} integer value={offer.subDiscountPercent} onChange={(v) => setOfferField('subDiscountPercent', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('2-pack discount (%)', 'خصم عبوة من 2 (%)')}</span>
                <NumberInput min={0} max={95} integer value={offer.twoPackDiscountPercent} onChange={(v) => setOfferField('twoPackDiscountPercent', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('3-pack discount (%)', 'خصم عبوة من 3 (%)')}</span>
                <NumberInput min={0} max={95} integer value={offer.threePackDiscountPercent} onChange={(v) => setOfferField('threePackDiscountPercent', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Free shipping over ($, 0 = off)', 'شحن مجاني للطلبات فوق ($، 0 = معطّل)')}</span>
                <NumberInput min={0} max={10_000} value={offer.freeShippingOver} onChange={(v) => setOfferField('freeShippingOver', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Shipping per extra unit ($)', 'الشحن لكل وحدة إضافية ($)')}</span>
                <NumberInput min={0} max={1_000} value={toNum(costs.extraUnitShipping ?? '1.50')} onChange={(v) => setCostNum('extraUnitShipping', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Shipping the buyer pays ($)', 'الشحن الذي يدفعه المشتري ($)')}</span>
                <NumberInput min={0} max={1_000} value={toNum(costs.shippingCharged)} onChange={(v) => setCostNum('shippingCharged', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Payment fee (%)', 'رسوم الدفع (%)')}</span>
                <NumberInput min={0} max={50} value={toNum(costs.feePercent)} onChange={(v) => setCostNum('feePercent', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Payment fee per order ($)', 'رسوم الدفع الثابتة للطلب ($)')}</span>
                <NumberInput min={0} max={100} value={toNum(costs.feeFixed)} onChange={(v) => setCostNum('feeFixed', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Days one unit lasts', 'عدد الأيام التي تكفيها الوحدة')}</span>
                <NumberInput min={1} max={365} integer value={daysPerUnit} onChange={(v) => setCostNum('daysPerUnit', v)} />
              </label>
            </div>
          </Advanced>

          {rows.length === 0 ? (
            <p className="muted">
              {bi('Enter a 1-unit price above $0 to calculate your offer ladder.', 'أدخل سعر وحدة واحدة أعلى من $0 لحساب سلّم العروض.')}
            </p>
          ) : (
            <>
              {recommendation && (
                <div className={`insight-banner ${recommendation.tone}`}>
                  <span>
                    <strong>{recommendation.lead}</strong> {recommendation.body}
                  </span>
                </div>
              )}

              <div className="offer-lab-tiers">
                {rows.map((r, idx) => {
                  const sim = simulateAdCpa(r, activeCpa);
                  const guard = evaluateMarginGuardrails(r, singlePrice, daysPerUnit);
                  const displayFeeShare = Math.max(0, 100 - sim.cogsShare - r.marginPercent);
                  const isBest = recommendation?.bestIndex === idx;
                  return (
                    <article
                      key={`${r.kind}-${r.label}`}
                      className={`offer-tier-card ${guard.marginBand}${isBest ? ' recommended' : ''}`}
                    >
                      <div className="offer-tier-head">
                        <div>
                          <strong>{localizeOfferOptionLabel(r.label, lang)}</strong>
                          <div className="muted small">
                            <bdi dir="ltr">{usd(r.price)}</bdi>{' '}
                            {r.shippingPaid === 0
                              ? bi('· Free ship', '· شحن مجاني')
                              : lang === 'ar'
                                ? <>· +<bdi dir="ltr">{usd(r.shippingPaid)}</bdi> شحن</>
                                : `· +${usd(r.shippingPaid)} ship`}
                          </div>
                        </div>
                        {guard.marginBand === 'fail' ? (
                          <span className="guard-pill bad">
                            <bdi dir="ltr">{r.marginPercent}%</bdi> {bi('Too low', 'منخفض جدًا')}
                          </span>
                        ) : (
                          <span className="muted small">
                            {lang === 'ar' ? (
                              <>حصة <bdi dir="ltr">{r.marginPercent}%</bdi></>
                            ) : (
                              `${r.marginPercent}% share`
                            )}
                            {' · '}
                            {guard.marginBand === 'target' ? bi('Good', 'جيد') : bi('Fair', 'مقبول')}
                          </span>
                        )}
                      </div>

                      <div className="offer-tier-keep">
                        <div className="offer-tier-title">
                          <span className="muted small">{bi('You keep after ads', 'المتبقي لك بعد الإعلانات')}</span>
                          {isBest && <span className="offer-best-tag">{bi('Best for you', 'الأفضل لك')}</span>}
                        </div>
                        <strong className={`offer-keep-value ${sim.profitable ? 'good-text' : 'bad-text'}`}>
                          <bdi dir="ltr">
                            {sim.netProfit >= 0 ? '+' : ''}
                            {usd(sim.netProfit)}
                          </bdi>
                        </strong>
                      </div>

                      {(guard.discountOverCap || guard.zeroSingleShippingWarn) && (
                        <div className="guardrail-pills">
                          {guard.discountOverCap && (
                            <span className="guard-pill bad">
                              {lang === 'ar' ? (
                                <><bdi dir="ltr">-{guard.discountPercent}%</bdi> (يتجاوز حد 50%)</>
                              ) : (
                                `-${guard.discountPercent}% (>50% cap)`
                              )}
                            </span>
                          )}
                          {guard.zeroSingleShippingWarn && (
                            <span className="guard-pill warn">{bi('Free shipping on one unit', 'شحن مجاني لوحدة واحدة')}</span>
                          )}
                        </div>
                      )}

                      {showNumbers && (
                        <div className="offer-tier-extra">
                          <div className="offer-tier-metrics">
                            <div>
                              <span className="muted small">{bi('Most for ads per sale', 'الأقصى للإعلانات لكل بيعة')}</span>
                              <strong><bdi dir="ltr">{usd(r.breakEvenCpa)}</bdi></strong>
                            </div>
                            <div>
                              <span className="muted small">
                                {bi('Sales needed per $1 of ads (lower is easier)', 'المبيعات المطلوبة لكل $1 إعلانات (الأقل أسهل)')}
                              </span>
                              <strong>{r.breakEvenRoas !== null ? <bdi dir="ltr">${r.breakEvenRoas.toFixed(2)}</bdi> : '—'}</strong>
                            </div>
                            {guard.dailyCost !== null && (
                              <div>
                                <span className="muted small">{bi('Buyer pays per day', 'تكلفة اليوم على المشتري')}</span>
                                <strong>
                                  <bdi dir="ltr">{usd(guard.dailyCost)}</bdi>{' '}
                                  {lang === 'ar' ? `(${daysPerUnit * r.quantity} يومًا)` : `(${daysPerUnit * r.quantity}d)`}
                                </strong>
                              </div>
                            )}
                          </div>

                          <div
                            className="margin-stack-bar"
                            role="img"
                            aria-label={
                              lang === 'ar'
                                ? `المنتج ${sim.cogsShare}%، الشحن والرسوم ${displayFeeShare}%، المتبقي للإعلانات والربح ${r.marginPercent}%`
                                : `Product ${sim.cogsShare}%, shipping and fees ${displayFeeShare}%, left for ads and profit ${r.marginPercent}%`
                            }
                          >
                            {sim.cogsShare > 0 && <span className="stack-cogs" style={{ width: `${sim.cogsShare}%` }} />}
                            {displayFeeShare > 0 && <span className="stack-fees" style={{ width: `${displayFeeShare}%` }} />}
                            {r.marginPercent > 0 && <span className="stack-profit" style={{ width: `${r.marginPercent}%` }} />}
                          </div>

                          <div className="margin-legend small" aria-hidden="true">
                            <span><span className="legend-dot cogs" />{sim.cogsShare}%</span>
                            <span><span className="legend-dot fees" />{displayFeeShare}%</span>
                            <span><span className="legend-dot profit" />{r.marginPercent}%</span>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <p className="muted small">
                {bi(
                  'The % is the share of each sale left for ads and profit, after product, shipping and fees. 65% or more is Good, 50–64% is Fair, under 50% is Too low.',
                  'تمثّل النسبة المئوية حصة كل بيعة المتبقية للإعلانات والربح بعد خصم تكلفة المنتج والشحن والرسوم. 65% فأكثر «جيد»، و50–64% «مقبول»، وأقل من 50% «منخفض جدًا».',
                )}
              </p>

              <div className="offer-numbers-bar">
                <button
                  type="button"
                  className="btn small"
                  aria-expanded={showNumbers}
                  onClick={() => setShowNumbers(!showNumbers)}
                >
                  {showNumbers ? bi('Hide the numbers', 'إخفاء الأرقام') : bi('See the numbers', 'عرض الأرقام')}
                </button>
              </div>

              {showNumbers && (
                <div className="offer-numbers-notes">
                  <div className="margin-legend muted small">
                    <span>{bi('Where the money goes:', 'أين يذهب المبلغ:')}</span>
                    <span><span className="legend-dot cogs" />{bi('Product', 'المنتج')}</span>
                    <span><span className="legend-dot fees" />{bi('Shipping and fees', 'الشحن والرسوم')}</span>
                    <span><span className="legend-dot profit" />{bi('Left for ads and profit', 'المتبقي للإعلانات والربح')}</span>
                  </div>
                  {insight && <p className="muted small offer-shared-advice">{insight}</p>}
                  <p className="muted small offer-assumptions">
                    {lang === 'ar'
                      ? `رسوم الشحن التي تحصلها وعدد الأيام لكل وحدة (${daysPerUnit}) موجودة ضمن الإعدادات المتقدمة (Advanced).`
                      : `Shipping you charge and days per unit (${daysPerUnit}) are in Advanced.`}
                  </p>
                  {sharedAdvice && <p className="muted small offer-shared-advice">{sharedAdvice}</p>}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div id="offer-panel-mrr" role="tabpanel" aria-labelledby="offer-tab-mrr" className="mrr-sim">
          <div className="preset-strip" role="group" aria-label={bi('24-month MRR scenarios', 'سيناريوهات MRR لمدة 24 شهرًا')}>
            <span className="muted small">{bi('Examples:', 'أمثلة:')}</span>
            {MRR_SCENARIO_PRESETS.map((p) => {
              const isMatch = sameMrrInput(mrrInput, p.input);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={isMatch}
                  className={`chip-toggle ${isMatch ? 'on' : ''}`}
                  onClick={() => applyMrrPreset(p.input)}
                >
                  {lang === 'ar' ? (MRR_PRESET_LABEL_AR[p.id] ?? p.label) : p.label}
                </button>
              );
            })}
          </div>
          <div className="margin-inputs">
            <label className="margin-field">
              <span className="muted small">{bi('New sales in month 1 ($)', 'المبيعات الجديدة في الشهر 1 ($)')}</span>
              <NumberInput min={0} max={10_000_000} integer value={toNum(mrr.month1NewRevenue)} onChange={(v) => setMrrNum('month1NewRevenue', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Average order ($)', 'متوسط الطلب (AOV) ($)')}</span>
              <NumberInput min={1} max={10_000} value={Math.max(1, toNum(mrr.aov) || 50)} onChange={(v) => setMrrNum('aov', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Buyers who subscribe (%)', 'نسبة المشترين المشتركين (%)')}</span>
              <NumberInput min={0} max={100} value={toNum(mrr.subAdoptionPercent)} onChange={(v) => setMrrNum('subAdoptionPercent', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Subscribers who leave each month (%)', 'نسبة الإلغاء الشهري (%)')}</span>
              <NumberInput min={0} max={100} value={toNum(mrr.monthlyChurnPercent)} onChange={(v) => setMrrNum('monthlyChurnPercent', v)} />
            </label>
          </div>

          <Advanced
            defaults={
              lang === 'ar'
                ? `النمو ${ltr(`${toNum(mrr.monthlyGrowthPercent)}%`)} شهريًا · ربح كل تجديد ${ltr(`${toNum(mrr.renewalMarginPercent)}%`)}`
                : `growth ${toNum(mrr.monthlyGrowthPercent)}% per month · profit on each renewal ${toNum(mrr.renewalMarginPercent)}%`
            }
          >
            <div className="margin-inputs">
              <label className="margin-field">
                <span className="muted small">{bi('Growth per month (%)', 'النمو الشهري (%)')}</span>
                <NumberInput min={0} max={200} value={toNum(mrr.monthlyGrowthPercent)} onChange={(v) => setMrrNum('monthlyGrowthPercent', v)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Profit on each renewal (%)', 'الربح في كل تجديد (%)')}</span>
                <NumberInput min={0} max={100} value={toNum(mrr.renewalMarginPercent)} onChange={(v) => setMrrNum('renewalMarginPercent', v)} />
              </label>
            </div>
          </Advanced>

          <div className="filter-bar">
            <label className="check">
              <input
                type="checkbox"
                checked={mrr.adOffInYear2}
                onChange={(e) => setMrr({ ...mrr, adOffInYear2: e.target.checked })}
              />
              {bi('Test: stop all ads in year 2 (months 13 to 24)', 'اختبار: إيقاف كل الإعلانات في السنة الثانية (الأشهر 13 إلى 24)')}
            </label>
          </div>

          <div className="pulse-strip">
            <div className="pulse-card accent-emerald">
              <span className="tile-label">{bi('One buyer in 3 months', 'عائد المشتري خلال 3 أشهر')}</span>
              <span className="pulse-value"><bdi dir="ltr">${mrrSim.threeMonthLtv.toLocaleString('en')}</bdi></span>
            </div>
            <div className="pulse-card accent-indigo">
              <span className="tile-label">{bi('Renewal profit, year 1', 'ربح التجديدات، السنة 1')}</span>
              <span className="pulse-value"><bdi dir="ltr">${mrrSim.year1RenewalProfit.toLocaleString('en')}</bdi></span>
            </div>
            <div className="pulse-card accent-amber">
              <span className="tile-label">{bi('Renewal profit, year 2', 'ربح التجديدات، السنة 2')}</span>
              <span className="pulse-value"><bdi dir="ltr">${mrrSim.year2RenewalProfit.toLocaleString('en')}</bdi></span>
            </div>
            <div className="pulse-card accent-violet">
              <span className="tile-label">{bi('Subscribers in month 24', 'المشتركون في الشهر 24')}</span>
              <span className="pulse-value">{mrrSim.endActiveSubscribers.toLocaleString('en')}</span>
            </div>
          </div>

          <LineChart
            ariaLabel={bi('Total revenue per month over 24 months', 'إجمالي الإيرادات الشهرية خلال 24 شهرًا')}
            data={mrrSim.months.map((pt) => ({ label: `M${pt.month}`, value: pt.totalRevenue }))}
          />
          <p className="muted small">
            {lang === 'ar'
              ? `إجمالي الإيرادات الشهرية خلال 24 شهرًا، ${mrr.adOffInYear2 ? 'بدون إعلانات في السنة الثانية' : 'مع استمرار الإعلانات طوال المدة'}.`
              : `Total revenue per month for 24 months, ${mrr.adOffInYear2 ? 'with no ads in year 2' : 'with ads all the time'}.`}
          </p>

          <div className="insight-banner good">
            <span className="insight-badge">{bi('Discount or loyalty?', 'الخصم أم الولاء؟')}</span>
            <span>{localizeRetentionReading(ltvCompare, 1000, lang)}</span>
          </div>
        </div>
      )}
    </section>
  );
}
