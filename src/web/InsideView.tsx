import { Heading, Help } from './Help.tsx';
import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { hrefFor, navigate } from './route.ts';
import { safeHttpUrl } from './url.ts';
import { CopyButton } from './CopyButton.tsx';
import { NicheSelect } from './NicheSelect.tsx';
import { useRemembered } from './remembered.ts';
import { formatPrice } from './format.ts';
import { insideCsv, insidePrompt, OLD_INSIDE_NOTE, STATUS_TEXT, type InsideHero, type InsideResult } from '../shared/inside.ts';
import { restoreInsideState, type InsideState } from '../shared/remembered-shapes.ts';
import { ALL_NICHES_TEXT, nicheName } from '../shared/niche-registry.ts';
import { useShowAll } from './ShowAll.tsx';
import { useI18n } from './i18n.tsx';
import {
  formatCountServingsAr,
  INSIDE_STATUS_AR,
  localizedNicheLabel,
  OLD_INSIDE_NOTE_AR,
  translateInsideCellAr,
  translateInsideFlagAr,
  translateInsideTagAr,
} from '../shared/research-ar.ts';

const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB');

/** What's inside: the main products of a niche, their labels side by side (what's inside spec). */
export function InsideView() {
  const { lang, bi } = useI18n();
  const [saved, setSaved] = useRemembered<InsideState>('inside', { niche: null, nicheChosen: false }, restoreInsideState);
  const [result, setResult] = useState<InsideResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setResult(null);
  }, [saved]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api.inside(saved).then(
      (r) => {
        if (cancelled) return;
        // First visit: start at My store's niche, as on Gaps, until the user picks one.
        if (!saved.nicheChosen && saved.niche === null && r.mineNiche !== null) setSaved({ niche: r.mineNiche, nicheChosen: true });
        else setResult(r);
      },
      (e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [saved, reload]);

  const nicheLabel = saved.niche === null ? ALL_NICHES_TEXT : (nicheName(saved.niche) ?? 'this niche');
  const shownNicheLabel = localizedNicheLabel(saved.niche, lang);
  const downloadCsv = () => {
    if (!result) return;
    const blob = new Blob([`﻿${insideCsv(result)}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `whats-inside-${nicheLabel.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const anyRead = !!result?.heroes.some((h) => h.read);
  const visibleRows = useShowAll(result?.rows ?? [], 10);

  return (
    <main className="main">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="inside-page" className="title">{bi("What's inside", 'المكونات')}</Heading>
        </div>
        <p className="muted small">
          {bi(
            "The label of each store's main product, side by side. Amounts are as written on the brands' pages; claims about doses are not checked. Labels shown only as images can't be read.",
            'ملصق المنتج الرئيسي لكل متجر جنبًا إلى جنب. الكميات كما كُتبت في صفحات العلامات التجارية؛ ولا تُفحص الادعاءات المتعلقة بالجرعات. الملصقات المعروضة كصور فقط لا يمكن قراءتها.',
          )}
        </p>
      </header>

      <div className="filter-bar">
        <NicheSelect value={saved.niche} anyLabel={bi('All niches', 'كل النيتشات')} label={bi('Niche', 'النيتش')} onChange={(v) => setSaved({ niche: typeof v === 'number' ? v : null, nicheChosen: true })} />
        <Help id="niche" />
        <button className="btn" onClick={downloadCsv} disabled={!anyRead}>
          {bi('Download CSV', 'تنزيل CSV')}
        </button>
        <CopyButton
          label={bi('Copy question for Claude', 'نسخ سؤال إلى Claude')}
          doneLabel={bi('Copied. Paste it into Claude', 'تم النسخ. الصقه في Claude')}
          title={lang === 'ar' ? 'ينسخ سؤالًا جاهزًا مع بيانات هذه الصفحة لتلصقه في Claude وتطلب تحليلًا متخصصًا.' : undefined}
          text={() => (result ? insidePrompt(result, nicheLabel) : '')}
          disabled={!anyRead}
        />
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {!result && !error && <p className="muted">{bi('Loading…', 'جارٍ التحميل…')}</p>}
      {result && result.heroes.length === 0 && (
        <div className="empty">
          <p className="empty-title">
            {saved.niche !== null
              ? bi(`No main product labels in ${nicheLabel} yet`, `لا توجد ملصقات منتجات رئيسية في ${shownNicheLabel} بعد`)
              : bi('No main products to inspect yet', 'لا توجد منتجات رئيسية لفحصها بعد')}
          </p>
          <p>{bi('Look up competitor stores first, then click “Read page” on each main product to compare ingredients, doses, and cost per serving side by side.', 'افحص متاجر المنافسين أولًا، ثم اضغط «قراءة الصفحة» على كل منتج رئيسي لمقارنة المكونات والجرعات وتكلفة الحصة جنبًا إلى جنب.')}</p>
          <div className="empty-actions">
            {saved.niche !== null && (
              <button type="button" className="btn" onClick={() => setSaved({ niche: null, nicheChosen: true })}>
                {bi('Show all niches', 'عرض كل النيتشات')}
              </button>
            )}
            <button type="button" className="btn primary" onClick={() => navigate({ view: 'search' })}>
              {bi('Search a competitor', 'ابحث عن منافس')}
            </button>
            <button type="button" className="btn" onClick={() => navigate({ view: 'discover' })}>
              {bi('Discover stores', 'استكشف المتاجر')}
            </button>
          </div>
        </div>
      )}
      {result?.ratesMissing && (
        <p className="muted small">{bi("Exchange rates are not available right now: some costs per serving are in the store's own currency.", 'أسعار الصرف غير متاحة حاليًا: بعض تكاليف الحصة معروضة بعملة المتجر نفسه.')}</p>
      )}

      {result && result.heroes.length > 0 && (
        <section className="panel">
          <div className="table-scroll">
            <table className="compare inside-table">
              <thead>
                <tr>
                  <th>
                    {result.specs ? bi('Spec', 'المواصفة') : bi('Ingredient', 'المكوّن')}
                    <Help id="inside-table" />
                  </th>
                  {result.heroes.map((h) => (
                    <HeroHead key={h.domain} hero={h} onRead={() => setReload((n) => n + 1)} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.shown.map((row) => (
                  <tr key={row.key}>
                    <th>
                      {row.label}
                      <div className="muted small">
                        {bi(`used by ${row.usedBy}`, `يستخدمه ${row.usedBy}`)}
                        {row.tag && <span className={`gap-chip ${row.tag === 'only one' ? 'open' : ''}`}>{lang === 'ar' ? translateInsideTagAr(row.tag) : row.tag}</span>}
                      </div>
                    </th>
                    {result.heroes.map((h) => {
                      const cell = row.cells[h.domain];
                      return (
                        <td key={h.domain} title={cell?.raw}>
                          {cell ? (lang === 'ar' ? translateInsideCellAr(cell.text) : cell.text) : ''}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {!result.rows.length && (
                  <tr>
                    <td colSpan={result.heroes.length + 1} className="muted">
                      {bi('No label read yet — use "Read page" on a main product.', 'لم يُقرأ أي ملصق بعد — اضغط «قراءة الصفحة» على أحد المنتجات الرئيسية.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {visibleRows.button}
        </section>
      )}
    </main>
  );
}

function HeroHead({ hero: h, onRead }: { hero: InsideHero; onRead: () => void }) {
  const { lang, bi } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.teardown(h.url);
      onRead();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const c = h.costPerServing;
  const heroHref = safeHttpUrl(h.url);
  return (
    <th className={h.mine ? 'mine-row' : ''}>
      <a href={hrefFor({ view: 'shop', domain: h.domain })}>
        {h.mine && '★ '}
        <bdi>{h.shopName}</bdi>
      </a>
      <div className="small">
        {heroHref ? (
          <a href={heroHref} target="_blank" rel="noreferrer noopener">
            <bdi>{h.title}</bdi>
          </a>
        ) : (
          <bdi>{h.title}</bdi>
        )}
      </div>
      {h.read ? (
        <div className="small">
          <strong>{lang === 'ar' ? INSIDE_STATUS_AR[h.read.status] : STATUS_TEXT[h.read.status]}</strong>
          {h.read.servings !== null && <> · {lang === 'ar' ? formatCountServingsAr(h.read.servings) : `${h.read.servings} servings`}</>}
          {c && (
            <div>
              <bdi dir="ltr">{c.usd !== null ? `≈ $${c.usd.toFixed(2)}` : formatPrice(c.amount, h.currency)}</bdi> {bi('per serving', 'لكل حصة')}
              <span className="muted"> ({c.kind === 'sub' ? bi('subscription price', 'سعر الاشتراك') : bi('one-time price', 'سعر الشراء الفردي')})</span>
            </div>
          )}
          {h.read.images.map((src, n) => {
            const imgHref = safeHttpUrl(src);
            if (!imgHref) return null;
            return (
              <div key={src}>
                <a href={imgHref} target="_blank" rel="noreferrer noopener">
                  {bi(`Label image ${n + 1}`, `صورة الملصق ${n + 1}`)}
                </a>
              </div>
            );
          })}
          {h.flags.map((f) => (
            <div key={f} className="inside-flag">{lang === 'ar' ? translateInsideFlagAr(f) : f}</div>
          ))}
        </div>
      ) : (
        h.teardownId !== null && <div className="muted small">{lang === 'ar' ? OLD_INSIDE_NOTE_AR : OLD_INSIDE_NOTE}</div>
      )}
      <div className="small">
        {h.readAt && (
          <a className="muted" href={hrefFor({ view: 'teardown', id: h.teardownId! })}>
            {bi(`read ${date(h.readAt)}`, `قُرئت ${date(h.readAt)}`)}
          </a>
        )}{' '}
        <button className="btn ghost small" onClick={read} disabled={busy}>
          {busy ? bi('Reading page…', 'جارٍ قراءة الصفحة…') : h.readAt ? bi('Read again', 'إعادة القراءة') : bi('Read page', 'قراءة الصفحة')}
        </button>
      </div>
      {error && <div className="teardown-error small">{error}</div>}
    </th>
  );
}
