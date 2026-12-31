import { useMemo } from 'react';
import { Advanced } from './Advanced.tsx';
import { CopyButton } from './CopyButton.tsx';
import { Heading } from './Help.tsx';
import { useI18n } from './i18n.tsx';
import { NumberInput } from './NumberInput.tsx';
import {
  FACTORY_GATE_ITEMS_AR,
  localizeSourcingPlan,
  SOURCING_PRESETS_AR,
} from '../shared/playbook-ar.ts';
import {
  addSourcingQuote,
  buildSupplierMessage,
  cloneSourcingInput,
  evaluateFactoryGate,
  evaluateSourcingPlan,
  FACTORY_GATE_ITEMS,
  formatSourcingPlanMarkdown,
  removeSourcingQuote,
  sameSourcingInput,
  SOURCING_PRESETS,
  type SupplierQuote,
} from '../shared/sourcing.ts';
import type { SourcingState } from '../shared/remembered-shapes.ts';

export interface SupplierMessageContext {
  brandName: string;
  productName: string;
  targetMoq: number;
  specs: string;
}

export interface PlaybookSourcingTabProps {
  sourcing: SourcingState;
  setSourcing: (next: SourcingState) => void;
  sourcingPlan: ReturnType<typeof evaluateSourcingPlan>;
  factoryGate: ReturnType<typeof evaluateFactoryGate>;
  onToggleFactoryId: (id: string) => void;
  showFactoryGate: boolean;
  onToggleFactoryGate: () => void;
  msgCtx: SupplierMessageContext;
  setMsgCtx: (next: SupplierMessageContext) => void;
}

/** Playbook sourcing tab: 40/60 first-order budget calculator and 10-point factory check. */
export function PlaybookSourcingTab({
  sourcing,
  setSourcing,
  sourcingPlan,
  factoryGate,
  onToggleFactoryId,
  showFactoryGate,
  onToggleFactoryGate,
  msgCtx,
  setMsgCtx,
}: PlaybookSourcingTabProps) {

  const { lang, bi } = useI18n();
  const localizedPlan = useMemo(
    () => localizeSourcingPlan(sourcingPlan, sourcing.input, lang),
    [sourcingPlan, sourcing.input, lang],
  );

  const setSourcingField = <K extends keyof SourcingState['input']>(key: K, val: SourcingState['input'][K]) =>
    setSourcing({ ...sourcing, input: { ...sourcing.input, [key]: val } });
  const setQuoteField = (index: number, patch: Partial<SupplierQuote>) =>
    setSourcing({
      ...sourcing,
      input: {
        ...sourcing.input,
        quotes: sourcing.input.quotes.map((q, i) => (i === index ? { ...q, ...patch } : q)),
      },
    });
  const addQuote = () =>
    setSourcing({ ...sourcing, input: addSourcingQuote(sourcing.input) });
  const removeQuote = (index: number) =>
    setSourcing({ ...sourcing, input: removeSourcingQuote(sourcing.input, index) });

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <Heading level={2} help="sourcing-gate">{bi('First order budget', 'ميزانية الطلب الأول')}</Heading>
          <div className="toolbar-row">
            <span className={`guard-pill ${sourcingPlan.passes40Rule ? 'good' : 'bad'}`}>
              {lang === 'ar'
                ? `${sourcingPlan.inventorySharePercent}% من رأس مالك في المخزون`
                : `${sourcingPlan.inventorySharePercent}% of your money in stock`}
            </span>
            <CopyButton
              label={bi('Copy plan', 'نسخ الخطة')}
              doneLabel={bi('Copied', 'تم النسخ')}
              className="btn small"
              text={() => formatSourcingPlanMarkdown(sourcing.input, sourcing.checkedFactoryIds)}
            />
          </div>
        </div>

        <p className="muted">
          {bi(
            'Keep the first order at 40% of your money or less. The other 60% pays for ads, videos and the next order.',
            'أبقِ الطلب الأول عند 40% من رأس مالك أو أقل. والباقي 60% يغطي الإعلانات والفيديوهات والطلب التالي.',
          )}
        </p>
        <div className="preset-strip" role="group" aria-label={bi('Example budgets', 'أمثلة لميزانيات')}>
          <span className="muted small">{bi('Examples:', 'أمثلة:')}</span>
          {SOURCING_PRESETS.map((p) => {
            const isMatch = sameSourcingInput(sourcing.input, p.input);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={isMatch}
                className={`chip-toggle ${isMatch ? 'on' : ''}`}
                onClick={() => setSourcing({ ...sourcing, input: cloneSourcingInput(p.input) })}
              >
                {lang === 'ar' ? (SOURCING_PRESETS_AR[p.id] ?? p.label) : p.label}
              </button>
            );
          })}
        </div>

        <div className="margin-inputs">
          <label className="margin-field">
            <span className="muted small">{bi('Money to start with ($)', 'رأس المال للبداية ($)')}</span>
            <NumberInput min={0} max={10_000_000} value={sourcing.input.totalCapital} onChange={(v) => setSourcingField('totalCapital', v)} />
          </label>
          <label className="margin-field">
            <span className="muted small">{bi('Units you expect to sell per day', 'الوحدات المتوقع بيعها يوميًا')}</span>
            <NumberInput min={0} max={100_000} value={sourcing.input.dailyUnitsSold} onChange={(v) => setSourcingField('dailyUnitsSold', v)} />
          </label>
        </div>
        <Advanced
          defaults={
            lang === 'ar'
              ? `${sourcing.input.currentStockUnits} وحدة في المخزون · ${sourcing.input.productionDays} يومًا للتصنيع · ${sourcing.input.qcDays + sourcing.input.shippingDays + sourcing.input.customsDays} يومًا للفحص والشحن · الطلب في شهر ${sourcing.input.orderMonth}`
              : `${sourcing.input.currentStockUnits} units in stock · ${sourcing.input.productionDays} days to produce · ${sourcing.input.qcDays + sourcing.input.shippingDays + sourcing.input.customsDays} days to check and ship · order in month ${sourcing.input.orderMonth}`
          }
        >
          <div className="margin-inputs">
            <label className="margin-field">
              <span className="muted small">{bi('Stock you have now (units)', 'المخزون الحالي لديك (وحدات)')}</span>
              <NumberInput min={0} max={10_000_000} integer value={sourcing.input.currentStockUnits} onChange={(v) => setSourcingField('currentStockUnits', v)} />
            </label>
            <label className="margin-field">
              <span className="muted small">{bi('Days to produce (3 spare days are added)', 'أيام التصنيع (تُضاف 3 أيام احتياطية)')}</span>
              <NumberInput min={0} max={365} integer value={sourcing.input.productionDays} onChange={(v) => setSourcingField('productionDays', v)} />
            </label>
            <div className="margin-field">
              <span className="muted small">{bi('Quality check, shipping and customs (days)', 'فحص الجودة والشحن والجمارك (أيام)')}</span>
              <div className="toolbar-row">
                <NumberInput min={0} max={90} integer value={sourcing.input.qcDays} onChange={(v) => setSourcingField('qcDays', v)} ariaLabel={bi('QC days', 'أيام فحص الجودة')} />
                <NumberInput min={0} max={180} integer value={sourcing.input.shippingDays} onChange={(v) => setSourcingField('shippingDays', v)} ariaLabel={bi('Shipping days', 'أيام الشحن')} />
                <NumberInput min={0} max={90} integer value={sourcing.input.customsDays} onChange={(v) => setSourcingField('customsDays', v)} ariaLabel={bi('Customs days', 'أيام الجمارك')} />
              </div>
            </div>
            <label className="margin-field">
              <span className="muted small">{bi('Order month, 1–12 (checks for Chinese holidays)', 'شهر الطلب 1–12 (للتنبيه بعطل الصين)')}</span>
              <NumberInput min={1} max={12} integer value={sourcing.input.orderMonth} onChange={(v) => setSourcingField('orderMonth', v)} />
            </label>
          </div>
        </Advanced>

        <div className="table-wrap sourcing-table-wrap">
          <table className="compare">
            <thead>
              <tr>
                <th>{bi('Pick', 'اختيار')}</th>
                <th>{bi('Supplier quote', 'عرض المورّد')}</th>
                <th>{bi('Units', 'الوحدات')}</th>
                <th>{bi('Unit price ($)', 'سعر الوحدة ($)')}</th>
                <th>{bi('Shipping per unit ($)', 'الشحن للوحدة ($)')}</th>
                <th>{bi('Total ($)', 'الإجمالي ($)')}</th>
                <th>{bi('Price check', 'فحص السعر')}</th>
              </tr>
            </thead>
            <tbody>
              {sourcing.input.quotes.map((q, idx) => {
                const poTotal = Math.round(q.moq * (q.unitPrice + q.freightPerUnit));
                const suspect = sourcingPlan.suspiciouslyCheapIndices.includes(idx);
                const isPicked = idx === sourcing.input.pickedIndex;
                return (
                  <tr key={`${idx}-${sourcing.input.quotes.length}`}>
                    <td>
                      <button
                        type="button"
                        className={`chip-toggle ${isPicked ? 'on' : ''}`}
                        aria-pressed={isPicked}
                        onClick={() => setSourcingField('pickedIndex', idx)}
                      >
                        {isPicked ? bi('Picked', 'مختار') : bi('Pick', 'اختر')}
                      </button>
                    </td>
                    <td className="sourcing-col-name">
                      <input
                        type="text"
                        maxLength={80}
                        aria-label={bi(`Supplier ${idx + 1} name`, `اسم المورّد ${idx + 1}`)}
                        value={q.supplier}
                        onChange={(e) => setQuoteField(idx, { supplier: e.target.value })}
                      />
                    </td>
                    <td className="sourcing-col-num">
                      <NumberInput
                        min={1}
                        max={1_000_000}
                        integer
                        ariaLabel={bi(`Supplier ${idx + 1} MOQ`, `الحد الأدنى MOQ للمورّد ${idx + 1}`)}
                        value={q.moq}
                        onChange={(v) => setQuoteField(idx, { moq: v })}
                      />
                    </td>
                    <td className="sourcing-col-num">
                      <NumberInput
                        min={0}
                        max={10_000}
                        ariaLabel={bi(`Supplier ${idx + 1} unit price`, `سعر الوحدة للمورّد ${idx + 1}`)}
                        value={q.unitPrice}
                        onChange={(v) => setQuoteField(idx, { unitPrice: v })}
                      />
                    </td>
                    <td className="sourcing-col-num">
                      <NumberInput
                        min={0}
                        max={10_000}
                        ariaLabel={bi(`Supplier ${idx + 1} freight per unit`, `شحن الوحدة للمورّد ${idx + 1}`)}
                        value={q.freightPerUnit}
                        onChange={(v) => setQuoteField(idx, { freightPerUnit: v })}
                      />
                    </td>
                    <td>${poTotal.toLocaleString('en')}</td>
                    <td>
                      <div className="sourcing-peer-cell">
                        {suspect ? (
                          <span className="guard-pill bad">
                            {bi('30% or more below the others. Check quality.', 'أقل بـ 30% أو أكثر من البقية. تحقق من الجودة.')}
                          </span>
                        ) : (
                          <span className="muted">{bi('Normal price', 'سعر طبيعي')}</span>
                        )}
                        {sourcing.input.quotes.length > 1 && (
                          <button
                            type="button"
                            className="btn ghost small"
                            aria-label={bi(
                              `Remove ${q.supplier.trim() || `Supplier ${idx + 1}`}`,
                              `حذف ${q.supplier.trim() || `المورّد ${idx + 1}`}`,
                            )}
                            onClick={() => removeQuote(idx)}
                          >
                            {bi('Remove', 'حذف')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="toolbar-row sourcing-add-row">
          <button
            type="button"
            className="btn ghost small"
            onClick={addQuote}
            disabled={sourcing.input.quotes.length >= 6}
          >
            {lang === 'ar'
              ? `+ إضافة عرض مورّد (${sourcing.input.quotes.length}/6)`
              : `+ Add supplier quote (${sourcing.input.quotes.length}/6)`}
          </button>
        </div>

        <p className={`insight-banner ${sourcingPlan.passes40Rule ? '' : 'bad'} sourcing-summary`}>
          <span>
            {localizedPlan.summary}{' '}
            {sourcing.input.dailyUnitsSold > 0 ? (
              lang === 'ar' ? (
                <>
                  أعد الطلب بعد <strong>{sourcingPlan.reorderInDays} يومًا</strong>: مخزونك يكفي {sourcingPlan.daysOfStockLeft} يومًا والطلب الجديد يحتاج {sourcingPlan.totalLeadDays} يومًا.
                </>
              ) : (
                <>
                  Reorder in <strong>{sourcingPlan.reorderInDays} days</strong>: your stock lasts {sourcingPlan.daysOfStockLeft} days and a new order takes {sourcingPlan.totalLeadDays}.
                </>
              )
            ) : (
              <>{bi('Enter your daily sales to see when to reorder.', 'أدخل مبيعاتك اليومية لمعرفة متى تعيد الطلب.')}</>
            )}
          </span>
        </p>
        {localizedPlan.holidayWarning && (
          <p className="insight-banner warn sourcing-holiday">
            <strong>{bi('Holiday:', 'عطلة:')}</strong> {localizedPlan.holidayWarning}
          </p>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <Heading level={2} help="factory-gate">{bi('Factory check', 'فحص المصنع')}</Heading>
          <div className="toolbar-row">
            <span className={`guard-pill ${factoryGate.canPayDeposit ? 'good' : 'bad'}`}>
              {lang === 'ar'
                ? `${factoryGate.score} من 10 مكتملة · ${factoryGate.canPayDeposit ? 'يمكنك دفع عربون 30%' : 'لا تدفع أي عربون بعد'}`
                : `${factoryGate.score} of 10 checked · ${factoryGate.canPayDeposit ? 'you can pay the 30% deposit' : 'do not pay a deposit yet'}`}
            </span>
            <button
              type="button"
              className="btn ghost small"
              aria-expanded={showFactoryGate}
              onClick={onToggleFactoryGate}
            >
              {showFactoryGate
                ? bi('Hide checks and messages ▴', 'إخفاء الفحوص والرسائل ▴')
                : bi('Open checks and messages ▾', 'فتح الفحوص والرسائل ▾')}
            </button>
          </div>
        </div>

        {!showFactoryGate ? (
          <p className="muted small sourcing-collapsed-note">
            {bi(
              'Pass all 10 checks before you pay a 30% deposit. You also get 4 messages to send to suppliers.',
              'اجتز الفحوص العشرة كلها قبل دفع عربون 30%. وستحصل أيضًا على 4 رسائل جاهزة لإرسالها للموردين.',
            )}
          </p>
        ) : (
          <>
            <div className="market-gates">
              {FACTORY_GATE_ITEMS.map((item) => (
                <label key={item.id} className="check small">
                  <input
                    type="checkbox"
                    checked={sourcing.checkedFactoryIds.includes(item.id)}
                    onChange={() => onToggleFactoryId(item.id)}
                  />
                  {lang === 'ar' ? (FACTORY_GATE_ITEMS_AR[item.id] ?? item.label) : item.label}
                </label>
              ))}
            </div>

            <div className="margin-inputs sourcing-msg-inputs">
              <label className="margin-field">
                <span className="muted small">{bi('Brand name', 'اسم العلامة')}</span>
                <input type="text" value={msgCtx.brandName} onChange={(e) => setMsgCtx({ ...msgCtx, brandName: e.target.value })} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Product name', 'اسم المنتج')}</span>
                <input type="text" value={msgCtx.productName} onChange={(e) => setMsgCtx({ ...msgCtx, productName: e.target.value })} />
              </label>
              <label className="margin-field">
                <span className="muted small">{bi('Units to order first', 'عدد الوحدات للطلب الأول')}</span>
                <NumberInput min={50} integer value={msgCtx.targetMoq} onChange={(v) => setMsgCtx({ ...msgCtx, targetMoq: v })} />
              </label>
              <label className="margin-field wide">
                <span className="muted small">{bi('Formula and packaging', 'التركيبة والتغليف')}</span>
                <input type="text" value={msgCtx.specs} onChange={(e) => setMsgCtx({ ...msgCtx, specs: e.target.value })} />
              </label>
            </div>
            <div className="toolbar-row sourcing-msg-actions">
              <CopyButton label={bi('1. Copy price request', '1. نسخ طلب عرض سعر (RFQ)')} doneLabel={bi('Copied', 'تم النسخ')} text={() => buildSupplierMessage('rfq', msgCtx)} />
              <CopyButton label={bi('2. Copy factory questions', '2. نسخ أسئلة التحقق من المصنع')} doneLabel={bi('Copied', 'تم النسخ')} text={() => buildSupplierMessage('verification', msgCtx)} />
              <CopyButton label={bi('3. Copy sample request', '3. نسخ طلب العينات')} doneLabel={bi('Copied', 'تم النسخ')} text={() => buildSupplierMessage('sample', msgCtx)} />
              <CopyButton label={bi('4. Copy payment terms', '4. نسخ شروط الدفع')} doneLabel={bi('Copied', 'تم النسخ')} text={() => buildSupplierMessage('negotiation', msgCtx)} />
            </div>
          </>
        )}
      </section>
    </>
  );
}
