import { useMemo, useState } from 'react';
import { Advanced } from './Advanced.tsx';
import { LineChart } from './charts.tsx';
import { CopyButton } from './CopyButton.tsx';
import { formatPrice } from './format.ts';
import { Heading } from './Help.tsx';
import { useI18n } from './i18n.tsx';
import { useRemembered } from './remembered.ts';
import {
  buildMarginOptions,
  calculateMargins,
  evaluateMarginGuardrails,
  formatOfferPlanMarkdown,
  freeShippingThresholdOf,
  simulateAdCpa,
} from '../shared/margins.ts';
import {
  localizeMarginGuardrailVerdict,
  localizeOfferOptionLabel,
  localizeOfferRecommendation,
  localizeRetentionReading,
  ltr,
  MRR_PRESET_LABEL_AR,
} from '../shared/shop-ar.ts';
import {
  compareRetentionOffers,
  MRR_SCENARIO_PRESETS,
  sameMrrInput,
  simulateMrr24Months,
  type MrrInput,
} from '../shared/mrr.ts';
import {
  restoreMarginState,
  restoreMrrState,
  type MarginState,
  type MrrState,
} from '../shared/remembered-shapes.ts';
import type { ShopReport } from '../shared/shop.ts';

const DEFAULTS: MarginState = {
  unitCost: '8',
  shippingCost: '5',
  extraUnitShipping: '1.50',
  shippingCharged: '4.99',
  feePercent: '2.9',
  feeFixed: '0.30',
  daysPerUnit: '30',
};

const MRR_DEFAULTS: MrrState = {
  month1NewRevenue: '25000',
  aov: '50',
  monthlyGrowthPercent: '20',
  subAdoptionPercent: '70',
  monthlyChurnPercent: '10',
  renewalMarginPercent: '80',
  adSpendPercent: '35',
  adOffInYear2: true,
};

const toNum = (s: string | undefined) => {
  if (!s) return 0;
  const n = Number(s);
  return s.trim() === '' || !Number.isFinite(n) || n < 0 ? 0 : n;
};

export function MarginsPanel({ report }: { report: ShopReport }) {
  const { lang, bi } = useI18n();
  const [costs, setCosts] = useRemembered<MarginState>('margins', DEFAULTS, restoreMarginState);
  const [mrr, setMrr] = useRemembered<MrrState>('mrr', MRR_DEFAULTS, restoreMrrState);
  const [tab, setTab] = useState<'order' | 'mrr'>('order');
  const priced = useMemo(() => report.products.filter((p) => p.price !== null && p.price > 0), [report.products]);
  const defaultId = report.scorecard.hero?.id ?? priced[0]?.id ?? '';
  const [pickedId, setPickedId] = useState(defaultId);
  const [targetCpa, setTargetCpa] = useState<number | null>(null);

  const product = useMemo(
    () => priced.find((p) => p.id === pickedId) ?? priced.find((p) => p.id === defaultId) ?? priced[0] ?? null,
    [priced, pickedId, defaultId],
  );
  const offer = useMemo(
    () => (product ? report.offers?.products.find((o) => o.productId === product.id) ?? null : null),
    [product, report.offers],
  );
  const freeOver = useMemo(
    () => freeShippingThresholdOf(report.policies, report.currency),
    [report.policies, report.currency],
  );

  const options = useMemo(() => buildMarginOptions(product, offer), [product, offer]);
  const rows = useMemo(
    () =>
      calculateMargins(options, {
        unitCost: toNum(costs.unitCost),
        shippingCost: toNum(costs.shippingCost),
        extraUnitShipping: toNum(costs.extraUnitShipping),
        shippingCharged: toNum(costs.shippingCharged),
        feePercent: toNum(costs.feePercent),
        feeFixed: toNum(costs.feeFixed),
        freeShippingOver: freeOver,
      }),
    [options, costs, freeOver],
  );
  const singlePrice = rows.find((r) => r.quantity === 1 && r.kind === 'one-time')?.price ?? product?.price ?? null;
  const daysPerUnit = Math.max(1, toNum(costs.daysPerUnit) || 30);
  const money = (n: number) => formatPrice(n, report.currency);

  const setField = (key: keyof MarginState, value: string) => setCosts({ ...costs, [key]: value });
  const setMrrField = <K extends keyof MrrState>(key: K, value: MrrState[K]) => setMrr({ ...mrr, [key]: value });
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

  const maxBreakEven = Math.max(...rows.map((r) => r.breakEvenCpa), 20);
  const maxSlider = Math.max(50, Math.ceil(maxBreakEven * 1.4));
  const defaultCpa = Math.max(0, Math.round((rows[0]?.breakEvenCpa ?? 20) * 0.65));
  const activeCpa = targetCpa === null ? defaultCpa : Math.min(maxSlider, Math.max(0, targetCpa));
  const breakEvenPreset = Math.max(0, Math.round(rows[0]?.breakEvenCpa ?? 0));
  const recommendation = useMemo(
    () => localizeOfferRecommendation(rows, activeCpa, singlePrice, report.currency, daysPerUnit, lang),
    [rows, activeCpa, singlePrice, report.currency, daysPerUnit, lang],
  );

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
        monthlyPrice: Math.max(1, singlePrice ?? (toNum(mrr.aov) || 34)),
        discountCrPercent: 3.0,
        discountRetentionMonths: 2,
        balancedCrPercent: 2.5,
        balancedRetentionMonths: 5,
      }),
    [singlePrice, mrr.aov],
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="margins">{bi('What you would earn', 'كم ستربح')}</Heading>
        <div className="toolbar-row">
          <CopyButton
            label={bi('Copy plan', 'نسخ الخطة')}
            doneLabel={bi('Copied', 'تم النسخ')}
            text={() =>
              formatOfferPlanMarkdown({
                offer: {
                  productName: product ? `${report.name} — ${product.title}` : report.name,
                  singlePrice: singlePrice ?? 0,
                  subDiscountPercent: 0,
                  twoPackDiscountPercent: 0,
                  threePackDiscountPercent: 0,
                  freeShippingOver: freeOver ?? 0,
                },
                rows,
                daysPerUnit,
                targetCpa: activeCpa,
                mrr: mrrSim,
                adOffInYear2: mrr.adOffInYear2,
                retentionReading: ltvCompare.reading,
                currency: report.currency,
                freeShippingNote:
                  freeOver === 0
                    ? 'Free shipping on all orders'
                    : freeOver !== null
                      ? `Free shipping over ${money(freeOver)}`
                      : 'Standard buyer shipping',
              })
            }
          />
          {tab === 'order' && priced.length > 1 && product && (
            <select
              value={product.id}
              onChange={(e) => {
                setPickedId(e.target.value);
                setTargetCpa(null);
              }}
              aria-label={bi('Product for margin calculation', 'المنتج لحساب الهامش')}
            >
              {priced.map((p) => (
                <option key={p.id} value={p.id}>
                  <bdi>{p.title}</bdi>
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="offer-mode-bar">
        <div className="segmented" role="tablist" aria-label={bi('Margin mode', 'وضع حساب الهامش')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'order'}
            className={tab === 'order' ? 'active' : ''}
            onClick={() => setTab('order')}
          >
            {bi('First order', 'الطلب الأول')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mrr'}
            className={tab === 'mrr' ? 'active' : ''}
            onClick={() => setTab('mrr')}
          >
            {bi('24 months of subscriptions', '24 شهرًا من الاشتراكات')}
          </button>
        </div>
      </div>

      {tab === 'order' ? (
        !report.productsAvailable || rows.length === 0 ? (
          <p className="muted">
            {bi('Not available: no priced products found for this store.', 'غير متاح: لم يُعثر على منتجات مسعّرة لهذا المتجر.')}
          </p>
        ) : (
          <>
            <p className="muted">
              {bi(
                'Fill in your own costs. Keep at least 50% before ads (Playbook minimum); 50–64% is Fair, 65–75% is Good. Keep discounts at 50% or less.',
                'أدخل تكاليفك الخاصة. احتفظ بنسبة 50% على الأقل قبل الإعلانات (الحد الأدنى في الدليل)؛ 50–64% مقبول، و65–75% جيد. وأبقِ الخصومات عند 50% أو أقل.',
              )}
            </p>
            <div className="margin-inputs">
              <label className="margin-field">
                <span className="muted small">
                  {bi(
                    `What one unit costs you${report.currency ? ` (${report.currency})` : ''}`,
                    `تكلفة الوحدة الواحدة عليك${report.currency ? ` (${report.currency})` : ''}`,
                  )}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={costs.unitCost}
                  onChange={(e) => setField('unitCost', e.target.value)}
                />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('What you pay to ship it', 'تكلفة الشحن عليك')}</span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={costs.shippingCost}
                  onChange={(e) => setField('shippingCost', e.target.value)}
                />
              </label>
            </div>
            <Advanced
              defaults={
                lang === 'ar'
                  ? `يدفع المشتري ${ltr(money(toNum(costs.shippingCharged)))} شحنًا · رسوم الدفع ${toNum(costs.feePercent)}% + ${ltr(money(toNum(costs.feeFixed)))} · ${ltr(money(toNum(costs.extraUnitShipping)))} لكل وحدة إضافية · تكفي الوحدة ${daysPerUnit} يومًا`
                  : `buyer pays ${money(toNum(costs.shippingCharged))} shipping · payment fee ${toNum(costs.feePercent)}% + ${money(toNum(costs.feeFixed))} · ${money(toNum(costs.extraUnitShipping))} per extra unit · one unit lasts ${daysPerUnit} days`
              }
            >
              <div className="margin-inputs">
                <label className="margin-field">
                  <span className="muted small">{bi('Shipping the buyer pays', 'الشحن الذي يدفعه المشتري')}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={costs.shippingCharged}
                    onChange={(e) => setField('shippingCharged', e.target.value)}
                  />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Shipping per extra unit', 'الشحن لكل وحدة إضافية')}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={costs.extraUnitShipping ?? '1.50'}
                    onChange={(e) => setField('extraUnitShipping', e.target.value)}
                  />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Payment fee (%)', 'رسوم الدفع (%)')}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={costs.feePercent}
                    onChange={(e) => setField('feePercent', e.target.value)}
                  />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Payment fee per order', 'رسوم الدفع الثابتة للطلب')}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.05"
                    value={costs.feeFixed}
                    onChange={(e) => setField('feeFixed', e.target.value)}
                  />
                </label>
                <label className="margin-field">
                  <span className="muted small">{bi('Days one unit lasts', 'عدد الأيام التي تكفيها الوحدة')}</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={costs.daysPerUnit ?? '30'}
                    onChange={(e) => setField('daysPerUnit', e.target.value)}
                  />
                </label>
              </div>
            </Advanced>

            <div className="cpa-simulator">
              <div className="cpa-sim-head">
                <strong>
                  {lang === 'ar' ? (
                    <>إذا كلّفك البيع الواحد <bdi dir="ltr">{money(activeCpa)}</bdi> في الإعلانات</>
                  ) : (
                    `If one sale costs you ${money(activeCpa)} in ads`
                  )}
                </strong>
                <div className="cpa-presets">
                  {[15, 25, 40].map((val) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={activeCpa === val}
                      className={`chip-toggle ${activeCpa === val ? 'on' : ''}`}
                      onClick={() => setTargetCpa(val)}
                    >
                      <bdi dir="ltr">{money(val)}</bdi>
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={activeCpa === breakEvenPreset}
                    className={`chip-toggle ${activeCpa === breakEvenPreset ? 'on' : ''}`}
                    onClick={() => setTargetCpa(breakEvenPreset)}
                  >
                    {lang === 'ar' ? (
                      <>نقطة التعادل (<bdi dir="ltr">{money(breakEvenPreset)}</bdi>)</>
                    ) : (
                      `Break-even (${money(breakEvenPreset)})`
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

            {recommendation && (
              <div className={`insight-banner ${recommendation.tone}`}>
                <span>
                  <strong>{recommendation.lead}</strong> {recommendation.body}
                </span>
              </div>
            )}

            <div className="margin-meta-bar">
              <div className="margin-legend small muted">
                <span><i className="legend-dot cogs" /> {bi('Product', 'المنتج')}</span>
                <span><i className="legend-dot fees" /> {bi('Shipping and fees', 'الشحن والرسوم')}</span>
                <span><i className="legend-dot profit" /> {bi('Left for ads and profit', 'المتبقي للإعلانات والربح')}</span>
              </div>
              <span className="muted small">
                {freeOver === 0
                  ? bi('Free shipping on all orders', 'شحن مجاني على جميع الطلبات')
                  : freeOver !== null
                    ? lang === 'ar'
                      ? <>شحن مجاني للطلبات فوق <bdi dir="ltr">{money(freeOver)}</bdi></>
                      : `Free shipping over ${money(freeOver)}`
                    : bi('Standard buyer shipping', 'شحن قياسي يدفعه المشتري')}
                {!report.offers && bi(' · Read offers to add their bundles', ' · اقرأ العروض لإضافة باقاتهم')}
              </span>
            </div>

            <div className="table-wrap">
              <table className="offers margin-table">
                <thead>
                  <tr>
                    <th>{bi('Option', 'الخيار')}</th>
                    <th>{bi('Buyer pays', 'يدفع المشتري')}</th>
                    <th>{bi('Where the money goes', 'أين يذهب المبلغ')}</th>
                    <th title={bi('Break-even CPA', 'CPA التعادل')}>
                      {bi('Most you can pay for ads per sale', 'أقصى ما يمكنك دفعه للإعلانات لكل بيعة')}
                    </th>
                    <th>{bi('You keep after ads', 'المتبقي لك بعد الإعلانات')}</th>
                    <th title={bi('Break-even ROAS: sales for each 1 spent on ads', 'ROAS التعادل: المبيعات لكل 1 يُنفق على الإعلانات')}>
                      {lang === 'ar' ? (
                        <>المبيعات المطلوبة مقابل كل <bdi dir="ltr">{report.currency === 'USD' ? '$1' : money(1)}</bdi> إعلانات (الأقل أسهل)</>
                      ) : (
                        `Sales needed per ${report.currency === 'USD' ? '$1' : money(1)} of ads (lower is easier)`
                      )}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => {
                    const sim = simulateAdCpa(r, activeCpa);
                    const guard = evaluateMarginGuardrails(r, singlePrice, daysPerUnit);
                    const verdict = localizeMarginGuardrailVerdict(r, singlePrice, daysPerUnit, lang);
                    const splitTitle =
                      lang === 'ar'
                        ? `COGS ${sim.cogsShare}% (${money(r.cogs)}) · الشحن والرسوم ${sim.feeShipShare}% (${money(r.totalCost - r.cogs)}) · مساحة الإعلانات ${sim.profitShare}% (${money(r.breakEvenCpa)})`
                        : `COGS ${sim.cogsShare}% (${money(r.cogs)}) · Shipping & fee ${sim.feeShipShare}% (${money(r.totalCost - r.cogs)}) · Ad room ${sim.profitShare}% (${money(r.breakEvenCpa)})`;
                    const isBest = recommendation?.bestIndex === idx;
                    return (
                      <tr key={`${r.kind}-${r.label}`}>
                        <td>
                          <div className="offer-tier-title">
                            <strong>{localizeOfferOptionLabel(r.label, lang)}</strong>
                            {isBest && <span className="offer-best-tag">{bi('Best for you', 'الأفضل لك')}</span>}
                          </div>
                          <div className="guardrail-pills">
                            <span title={verdict} className={`guard-pill ${guard.marginBand === 'target' ? 'good' : guard.marginBand === 'warn' ? 'warn' : 'bad'}`}>
                              {lang === 'ar'
                                ? `${r.marginPercent}% هامش${guard.marginBand === 'target' ? '' : guard.marginBand === 'warn' ? '، مقبول' : '، منخفض جدًا'}`
                                : `${r.marginPercent}% margin${guard.marginBand === 'target' ? '' : guard.marginBand === 'warn' ? ', thin' : ', too low'}`}
                            </span>
                            {guard.dailyCost !== null && (
                              <span className="guard-pill info">
                                {lang === 'ar' ? (
                                  <>يدفع المشتري <bdi dir="ltr">{money(guard.dailyCost)}</bdi>/يوم</>
                                ) : (
                                  `Buyer pays ${money(guard.dailyCost)}/day`
                                )}
                              </span>
                            )}
                            {guard.discountOverCap && (
                              <span className="guard-pill bad">
                                {lang === 'ar'
                                  ? `خصم ${guard.discountPercent}%، يتجاوز 50%`
                                  : `${guard.discountPercent}% discount, over 50%`}
                              </span>
                            )}
                            {guard.zeroSingleShippingWarn && (
                              <span
                                className="guard-pill warn"
                                title={bi(
                                  'Charge $2.99–$4.99 shipping on one unit, so free shipping becomes a reason to buy more.',
                                  'أضف رسوم شحن $2.99–$4.99 على وحدة واحدة ليصبح الشحن المجاني دافعًا لشراء أكثر.',
                                )}
                              >
                                {bi('no shipping paid on 1 unit', 'بدون شحن على وحدة واحدة')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <bdi dir="ltr">{money(r.price)}</bdi>
                          <div className="muted small">
                            {r.shippingPaid === 0
                              ? bi('free shipping', 'شحن مجاني')
                              : lang === 'ar'
                                ? <>+ <bdi dir="ltr">{money(r.shippingPaid)}</bdi> شحن</>
                                : `+ ${money(r.shippingPaid)} shipping`}
                          </div>
                        </td>
                        <td className="stack-cell">
                          <div className="margin-stack-bar" title={splitTitle}>
                            {sim.cogsShare > 0 && <span className="stack-cogs" style={{ width: `${sim.cogsShare}%` }} />}
                            {sim.feeShipShare > 0 && <span className="stack-fees" style={{ width: `${sim.feeShipShare}%` }} />}
                            {sim.profitShare > 0 && <span className="stack-profit" style={{ width: `${sim.profitShare}%` }} />}
                          </div>
                          <div className="muted small"><bdi dir="ltr">{sim.cogsShare}% / {sim.feeShipShare}% / {sim.profitShare}%</bdi></div>
                        </td>
                        <td className={r.profit <= 0 ? 'backup-error' : ''}>
                          <strong><bdi dir="ltr">{money(r.breakEvenCpa)}</bdi></strong>
                        </td>
                        <td>
                          <span className={`net-pill ${sim.profitable ? 'good' : 'bad'}`}>
                            <bdi dir="ltr">
                              {sim.netProfit >= 0 ? '+' : ''}
                              {money(sim.netProfit)}
                            </bdi>
                          </span>
                          {sim.roasAtTarget !== null && (
                            <div className="muted small">
                              {lang === 'ar' ? (
                                <><bdi dir="ltr">{sim.roasAtTarget.toFixed(2)}x</bdi> عائد إعلانات</>
                              ) : (
                                `${sim.roasAtTarget.toFixed(2)}x ad return`
                              )}
                            </div>
                          )}
                        </td>
                        <td>{r.breakEvenRoas !== null ? <bdi dir="ltr">{r.breakEvenRoas.toFixed(2)}x</bdi> : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : (
        <div className="mrr-sim">
          <p className="muted">
            {bi(
              'Subscriptions keep earning after the first order. Aim for about 70% of buyers on a subscription and 10% or fewer leaving each month.',
              'الاشتراكات تواصل تحقيق الدخل بعد الطلب الأول. استهدف نحو 70% من المشترين على اشتراك ومغادرة 10% أو أقل شهريًا.',
            )}
          </p>
          <div className="preset-strip" role="group" aria-label={bi('Example subscription plans', 'أمثلة لخطط الاشتراك')}>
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
              <input type="number" min="0" step="1000" value={mrr.month1NewRevenue} onChange={(e) => setMrrField('month1NewRevenue', e.target.value)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Average order ($)', 'متوسط الطلب (AOV) ($)')}</span>
              <input type="number" min="1" step="5" value={mrr.aov} onChange={(e) => setMrrField('aov', e.target.value)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Buyers who subscribe (%)', 'نسبة المشترين المشتركين (%)')}</span>
              <input type="number" min="0" max="100" step="5" value={mrr.subAdoptionPercent} onChange={(e) => setMrrField('subAdoptionPercent', e.target.value)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Subscribers who leave each month (%)', 'نسبة الإلغاء الشهري (%)')}</span>
              <input type="number" min="0" max="100" step="1" value={mrr.monthlyChurnPercent} onChange={(e) => setMrrField('monthlyChurnPercent', e.target.value)} />
            </label>
          </div>
          <Advanced
            defaults={
              lang === 'ar'
                ? `نمو المبيعات ${toNum(mrr.monthlyGrowthPercent)}% شهريًا · ربح كل تجديد ${toNum(mrr.renewalMarginPercent)}%`
                : `sales grow ${toNum(mrr.monthlyGrowthPercent)}% a month · ${toNum(mrr.renewalMarginPercent)}% profit on each renewal`
            }
          >
            <div className="margin-inputs">
              <label className="margin-field">
                <span className="muted small">{bi('Growth per month (%)', 'النمو الشهري (%)')}</span>
                <input type="number" min="0" step="5" value={mrr.monthlyGrowthPercent} onChange={(e) => setMrrField('monthlyGrowthPercent', e.target.value)} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Profit on each renewal (%)', 'الربح في كل تجديد (%)')}</span>
                <input type="number" min="0" max="100" step="5" value={mrr.renewalMarginPercent} onChange={(e) => setMrrField('renewalMarginPercent', e.target.value)} />
              </label>
            </div>
          </Advanced>

          <div className="filter-bar">
            <label className="check">
              <input
                type="checkbox"
                checked={mrr.adOffInYear2}
                onChange={(e) => setMrrField('adOffInYear2', e.target.checked)}
              />
              {bi('Stop all ads in year 2 (months 13–24)', 'إيقاف كل الإعلانات في السنة الثانية (الأشهر 13–24)')}
            </label>
          </div>

          <div className="pulse-strip">
            <div className="pulse-card">
              <span className="tile-label">{bi('One buyer in 3 months', 'عائد المشتري خلال 3 أشهر')}</span>
              <span className="pulse-value"><bdi dir="ltr">${mrrSim.threeMonthLtv.toLocaleString('en')}</bdi></span>
            </div>
            <div className="pulse-card">
              <span className="tile-label">{bi('Renewal profit, year 1', 'ربح التجديدات، السنة 1')}</span>
              <span className="pulse-value"><bdi dir="ltr">${mrrSim.year1RenewalProfit.toLocaleString('en')}</bdi></span>
            </div>
            <div className="pulse-card">
              <span className="tile-label">{bi('Renewal profit, year 2', 'ربح التجديدات، السنة 2')}</span>
              <span className="pulse-value"><bdi dir="ltr">${mrrSim.year2RenewalProfit.toLocaleString('en')}</bdi></span>
            </div>
            <div className="pulse-card">
              <span className="tile-label">{bi('Subscribers in month 24', 'المشتركون في الشهر 24')}</span>
              <span className="pulse-value">{mrrSim.endActiveSubscribers.toLocaleString('en')}</span>
            </div>
          </div>

          <LineChart
            ariaLabel={bi('Total sales per month over 24 months', 'إجمالي المبيعات الشهرية خلال 24 شهرًا')}
            data={mrrSim.months.map((pt) => ({ label: `M${pt.month}`, value: pt.totalRevenue }))}
          />
          <p className="muted small">
            {lang === 'ar'
              ? `إجمالي المبيعات الشهرية خلال 24 شهرًا، ${mrr.adOffInYear2 ? 'مع إيقاف الإعلانات في الأشهر 13–24' : 'مع استمرار الإعلانات طوال المدة'}.`
              : `Total sales per month over 24 months, ${mrr.adOffInYear2 ? 'with no ads in months 13–24' : 'with ads all the time'}.`}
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
