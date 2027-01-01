import { Heading } from './Help.tsx';
import { safeHttpUrl } from './url.ts';
import { useI18n } from './i18n.tsx';
import { flagsOf, type InsideRead } from '../shared/inside.ts';
import { localizeInsideFlag, localizeInsideStatus, localizeOldInsideNote } from '../shared/shop-ar.ts';

const amount = (n: number | null, unit: string | null) => (n === null ? '—' : unit === '%' ? `${n}%` : `${n} ${unit ?? ''}`);

/** What's inside one teardown: the label, the specs, or why there is none (what's inside spec). */
export function InsidePanel({ inside }: { inside: InsideRead | undefined }) {
  const { lang, bi } = useI18n();
  return (
    <section className="panel inside-panel">
      <Heading level={2} help="inside-panel">{bi("What's inside", 'المكونات')}</Heading>
      {!inside ? (
        <p className="muted">{localizeOldInsideNote(lang)}</p>
      ) : (
        <>
          <p>
            <strong>{localizeInsideStatus(inside.status, lang)}</strong>
            {inside.servingSize && (
              lang === 'ar' ? <> · حجم الحصة {inside.servingSize}</> : <> · serving {inside.servingSize}</>
            )}
            {inside.servings !== null && (
              lang === 'ar' ? <> · {inside.servings} حصة</> : <> · {inside.servings} servings</>
            )}
          </p>
          {flagsOf(inside).map((f) => (
            <p key={f} className="note">{localizeInsideFlag(f, lang)}</p>
          ))}
          {inside.actives.some((a) => !a.inBlend) && (
            <div className="table-scroll">
              <table className="compare">
                <thead>
                  <tr>
                    <th>{bi('Ingredient', 'المكوّن')}</th>
                    <th>{bi('Amount', 'الكمية')}</th>
                    <th>{bi('% DV', '٪ القيمة اليومية (DV)')}</th>
                    <th>{bi('Note', 'ملاحظة')}</th>
                  </tr>
                </thead>
                <tbody>
                  {inside.actives.filter((a) => !a.inBlend).map((a, n) => (
                    <tr key={n}>
                      <td title={a.raw}>{a.name}</td>
                      <td>
                        {a.amount === null ? (
                          <span className="muted small">{bi('no dose', 'بدون جرعة')}</span>
                        ) : (
                          <bdi dir="ltr">{amount(a.amount, a.unit)}</bdi>
                        )}
                      </td>
                      <td><bdi dir="ltr">{a.dv ?? ''}</bdi></td>
                      <td className="muted small">{a.note ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {inside.blends.map((b) => (
            <p key={b.name}>
              <strong>{b.name}</strong>{' '}
              {b.total !== null ? <bdi dir="ltr">{amount(b.total, b.unit)}</bdi> : bi('(no total)', '(بدون إجمالي)')}{' '}
              — {bi('doses of each not shown:', 'جرعة كل مكوّن غير مذكورة:')}{' '}
              {b.members.join(', ') || bi('members not listed', 'المكونات غير مذكورة')}
            </p>
          ))}
          {inside.other && <p className="small">{bi('Other ingredients:', 'مكونات أخرى:')} {inside.other}</p>}
          {inside.contains && <p className="small">{bi('Contains:', 'يحتوي على:')} {inside.contains}</p>}
          {inside.freeOf && <p className="small">{bi('Free of:', 'خالٍ من:')} {inside.freeOf}</p>}
          {inside.specs.length > 0 && (
            <ul>
              {inside.specs.map((s) => (
                <li key={s.key}>
                  <strong>{s.key}</strong>: {s.value}
                </li>
              ))}
            </ul>
          )}
          {inside.images.length > 0 && (
            <p>
              {inside.images.map((src, n) => {
                const href = safeHttpUrl(src);
                if (!href) return null;
                return (
                  <a key={src} href={href} target="_blank" rel="noreferrer noopener">
                    {n ? ' · ' : ''}
                    {lang === 'ar' ? `صورة الملصق ${n + 1}` : `Label image ${n + 1}`}
                  </a>
                );
              })}
            </p>
          )}
          <p className="muted small">
            {bi(
              'Amounts as written on the page. Claims about doses are not checked.',
              'الكميات كما هي مكتوبة في الصفحة. لم يتم التحقق من صحة الادعاءات حول الجرعات.',
            )}
          </p>
        </>
      )}
    </section>
  );
}
