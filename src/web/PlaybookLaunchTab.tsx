import { useMemo } from 'react';
import { CopyButton } from './CopyButton.tsx';
import { Heading } from './Help.tsx';
import { useI18n } from './i18n.tsx';
import { NumberInput } from './NumberInput.tsx';
import {
  LEAN_FIVE_APPS_AR,
  localizeUtmNote,
  POST_PURCHASE_EMAILS_AR,
  PRELAUNCH_TEST_STEPS_AR,
} from '../shared/playbook-ar.ts';
import {
  buildCreatorUtmLink,
  formatPrelaunchChecklistMarkdown,
  LEAN_FIVE_APPS,
  POST_PURCHASE_EMAILS,
  PRELAUNCH_TEST_STEPS,
} from '../shared/sourcing.ts';

export interface CreatorUtmContext {
  storeUrl: string;
  handle: string;
  code: string;
  discountPercent: number;
}

export interface PlaybookLaunchTabProps {
  checkedLaunchIds: string[];
  onToggleLaunchId: (id: string) => void;
  utmCtx: CreatorUtmContext;
  setUtmCtx: (next: CreatorUtmContext) => void;
}

/** Playbook launch tab: phone test order, 5 post-purchase emails, 5 Shopify apps, and creator UTM builder. */
export function PlaybookLaunchTab({
  checkedLaunchIds,
  onToggleLaunchId,
  utmCtx,
  setUtmCtx,
}: PlaybookLaunchTabProps) {

  const { lang, bi } = useI18n();
  const utmPreview = useMemo(() => buildCreatorUtmLink(utmCtx), [utmCtx]);
  const utmNote = useMemo(
    () => localizeUtmNote(utmPreview, utmCtx.discountPercent, lang),
    [utmPreview, utmCtx.discountPercent, lang],
  );
  const validLaunchIds = useMemo(
    () => new Set([...PRELAUNCH_TEST_STEPS.map((s) => s.id), ...POST_PURCHASE_EMAILS.map((e) => e.id)]),
    [],
  );
  const totalLaunchSteps = PRELAUNCH_TEST_STEPS.length + POST_PURCHASE_EMAILS.length;
  const launchDoneCount = useMemo(
    () => new Set(checkedLaunchIds.filter((id) => validLaunchIds.has(id))).size,
    [checkedLaunchIds, validLaunchIds],
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <Heading level={2} help="prelaunch-gate">{bi('Launch checks', 'فحوص الإطلاق')}</Heading>
        <div className="toolbar-row">
          <span className={`guard-pill ${launchDoneCount === totalLaunchSteps ? 'good' : 'info'}`}>
            {lang === 'ar' ? `${launchDoneCount} من ${totalLaunchSteps} مكتملة` : `${launchDoneCount} of ${totalLaunchSteps} done`}
          </span>
          <CopyButton
            label={bi('Copy checklist', 'نسخ القائمة')}
            doneLabel={bi('Copied', 'تم النسخ')}
            className="btn small"
            text={() =>
              formatPrelaunchChecklistMarkdown(checkedLaunchIds, {
                url: utmPreview.url,
                note: utmPreview.note,
                code: utmCtx.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                discountPercent: utmCtx.discountPercent,
              })
            }
          />
        </div>
      </div>

      <p className="muted">
        {bi(
          'Place a real test order on your phone before you spend money on ads. A broken checkout wastes every ad.',
          'نفّذ طلبًا تجريبيًا حقيقيًا على جوالك قبل إنفاق المال على الإعلانات. أي عطل في الدفع يضيّع كل إعلان.',
        )}
      </p>
      <div className="pdp-nine-grid">
        <div className="market-q-card">
          <strong>{bi('Test order on your phone', 'الطلب التجريبي على الجوال')}</strong>
          {PRELAUNCH_TEST_STEPS.map((st) => (
            <label key={st.id} className="check small">
              <input
                type="checkbox"
                checked={checkedLaunchIds.includes(st.id)}
                onChange={() => onToggleLaunchId(st.id)}
              />
              {lang === 'ar' ? (PRELAUNCH_TEST_STEPS_AR[st.id] ?? st.label) : st.label}
            </label>
          ))}
        </div>

        <div className="market-q-card">
          <strong>{bi('5 emails after the purchase (day 0–30)', '5 رسائل بعد الشراء (اليوم 0–30)')}</strong>
          {POST_PURCHASE_EMAILS.map((em) => {
            const emAr = lang === 'ar' ? POST_PURCHASE_EMAILS_AR[em.id] : null;
            return (
              <label key={em.id} className="check small">
                <input
                  type="checkbox"
                  checked={checkedLaunchIds.includes(em.id)}
                  onChange={() => onToggleLaunchId(em.id)}
                />
                <span><strong>{emAr?.day ?? em.day}:</strong> {emAr?.purpose ?? em.purpose}</span>
              </label>
            );
          })}
        </div>

        <div className="market-q-card">
          <strong>{bi('5 Shopify apps to start with', '5 تطبيقات Shopify للبداية')}</strong>
          <ul className="playbook-bullets">
            {LEAN_FIVE_APPS.map((app) => {
              const appAr = lang === 'ar' ? LEAN_FIVE_APPS_AR[app.name] : null;
              return (
                <li key={app.name} className="small">
                  <strong>{app.name}</strong>: {appAr?.role ?? app.role} <span className="muted">({appAr?.costRule ?? app.costRule})</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="market-q-card launch-utm-card">
        <div className="market-q-head">
          <strong>{bi('Link for a creator (15–20% commission works best)', 'رابط صانع المحتوى (عمولة 15–20% هي الأنسب)')}</strong>
          {(!utmPreview.validUrl || !utmPreview.commissionOk) && <span className="guard-pill warn">{utmNote}</span>}
        </div>
        <div className="margin-inputs">
          <label className="margin-field wide">
            <span className="muted small">{bi('Product page URL', 'رابط صفحة المنتج (URL)')}</span>
            <input type="text" dir={lang === 'ar' ? 'ltr' : undefined} value={utmCtx.storeUrl} onChange={(e) => setUtmCtx({ ...utmCtx, storeUrl: e.target.value })} />
          </label>
          <label className="margin-field">
            <span className="muted small">{bi('Creator handle', 'حساب صانع المحتوى')}</span>
            <input type="text" dir={lang === 'ar' ? 'ltr' : undefined} value={utmCtx.handle} onChange={(e) => setUtmCtx({ ...utmCtx, handle: e.target.value })} />
          </label>
          <label className="margin-field">
            <span className="muted small">{bi('Discount code', 'كود الخصم')}</span>
            <input type="text" dir={lang === 'ar' ? 'ltr' : undefined} value={utmCtx.code} onChange={(e) => setUtmCtx({ ...utmCtx, code: e.target.value })} />
          </label>
          <label className="margin-field">
            <span className="muted small">{bi('Commission (%)', 'العمولة (%)')}</span>
            <NumberInput min={0} max={50} integer value={utmCtx.discountPercent} onChange={(v) => setUtmCtx({ ...utmCtx, discountPercent: v })} />
          </label>
        </div>
        <div className="toolbar-row">
          <code className="launch-utm-url" dir={lang === 'ar' ? 'ltr' : undefined}>{utmPreview.url}</code>
          <CopyButton label={bi('Copy link', 'نسخ الرابط')} doneLabel={bi('Copied', 'تم النسخ')} text={() => utmPreview.url} />
        </div>
      </div>
    </section>
  );
}
