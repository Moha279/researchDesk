import { useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { useFocusTrap } from './focus-trap.ts';
import { useI18n } from './i18n.tsx';
import { formatArabicCount, formatShopsCount } from '../shared/i18n.ts';
import { NICHE_PALETTE, type NicheInfo } from '../shared/niches.ts';

const words = (text: string) => text.split(',').map((w) => w.trim()).filter(Boolean);

/** The "Niches" window: add, rename, colour, tags, words Trends ignores, health checks, order, delete. */
export function NichesDialog({ list, onChanged, onClose }: { list: NicheInfo[]; onChanged: () => Promise<void>; onClose: () => void }) {
  const { lang, bi } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  // Bumped after every save or refusal, so the rows redraw with the saved values (a refused name goes back).
  const [version, setVersion] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.info-card, .help-card, .copy-dialog, .palette-modal')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      if (!mountedRef.current) return;
      setError(null);
      await onChanged();
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
      await onChanged().catch(() => {});
    } finally {
      if (mountedRef.current) setVersion((v) => v + 1);
    }
  };

  const move = (index: number, by: -1 | 1) => {
    const ids = list.map((n) => n.id);
    const to = index + by;
    if (to < 0 || to >= ids.length) return;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    void run(() => api.reorderNiches(ids));
  };

  const remove = async (n: NicheInfo) => {
    try {
      const usage = await api.nicheUsage(n.id);
      if (!mountedRef.current) return;
      const msg =
        lang === 'ar'
          ? `هل تريد حذف "${n.name}"؟ سيصبح ما يلي بدون نيتش: ${formatShopsCount(usage.shops, 'ar')} و${formatArabicCount(usage.items, {
              one: 'عنصر محفوظ واحد',
              two: 'عنصران محفوظان',
              few: 'عناصر محفوظة',
              many: 'عنصرًا محفوظًا',
              hundred: 'عنصر محفوظ',
            })}.`
          : `Delete "${n.name}"? ${usage.shops} shop${usage.shops === 1 ? '' : 's'} and ${usage.items} saved item${usage.items === 1 ? '' : 's'} will have no niche.`;
      if (window.confirm(msg)) await run(() => api.deleteNiche(n.id));
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const add = () => {
    if (!newName.trim()) return;
    void run(async () => {
      await api.createNiche({ name: newName });
      if (mountedRef.current) setNewName('');
    });
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="dialog niches-dialog" role="dialog" aria-modal="true" aria-labelledby="niches-title" tabIndex={-1}>
        <header className="dialog-head">
          <h2 id="niches-title">{bi('Niches', 'النيتشات')}</h2>
          <button type="button" className="btn ghost" onClick={onClose} aria-label={bi('Close', 'إغلاق')}>
            ✕
          </button>
        </header>
        <div className="dialog-body">
          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}
          <p className="muted small">
            {bi(
              'Your niches are used for shops, saved items, quotes and every niche filter. Changes save straight away.',
              'تُستخدم النيتشات للمتاجر والعناصر المحفوظة والاقتباسات وجميع فلاتر النيتش. تُحفظ التغييرات فورًا.',
            )}
          </p>
          <ul className="niche-rows">
            {list.map((n, i) => (
              <li key={`${n.id}:${version}`} className="niche-row">
                <div className="niche-row-head">
                  <button
                    type="button"
                    className="colour-dot"
                    style={{ background: n.colour }}
                    aria-label={bi(`Change colour of ${n.name}`, `تغيير لون ${n.name}`)}
                    title={bi('Click to change the colour', 'اضغط لتغيير اللون')}
                    onClick={() => {
                      const next = NICHE_PALETTE[(NICHE_PALETTE.indexOf(n.colour) + 1) % NICHE_PALETTE.length];
                      void run(() => api.updateNiche(n.id, { colour: next }));
                    }}
                  />
                  <input
                    defaultValue={n.name}
                    maxLength={40}
                    aria-label={bi('Niche name', 'اسم النيتش')}
                    onBlur={(e) => e.target.value.trim() !== n.name && run(() => api.updateNiche(n.id, { name: e.target.value }))}
                  />
                  <label className="check">
                    <input type="checkbox" checked={n.healthChecks} onChange={(e) => run(() => api.updateNiche(n.id, { healthChecks: e.target.checked }))} />
                    {bi('Health claim checks', 'فحوص الادّعاءات الصحية')}
                  </label>
                  <button type="button" className="btn ghost small" onClick={() => move(i, -1)} disabled={i === 0} aria-label={bi(`Move ${n.name} up`, `نقل ${n.name} للأعلى`)}>
                    ↑
                  </button>
                  <button type="button" className="btn ghost small" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={bi(`Move ${n.name} down`, `نقل ${n.name} للأسفل`)}>
                    ↓
                  </button>
                  <button type="button" className="btn danger-ghost small" onClick={() => remove(n)}>
                    {bi('Delete', 'حذف')}
                  </button>
                </div>
                <label className="niche-field">
                  {bi('Suggested tags', 'وسوم مقترحة')}
                  <input
                    defaultValue={n.tags.join(', ')}
                    placeholder="serum, spf, acne"
                    onBlur={(e) => e.target.value !== n.tags.join(', ') && run(() => api.updateNiche(n.id, { tags: words(e.target.value) }))}
                  />
                </label>
                <label className="niche-field">
                  {bi(
                    'Words Trends ignores (every shop in this niche uses them)',
                    'كلمات يتجاهلها قسم الترندات (تُطبَّق على كل متجر في هذا النيتش)',
                  )}
                  <input
                    defaultValue={n.trendIgnore.join(', ')}
                    placeholder="serum, skin, cream"
                    onBlur={(e) =>
                      e.target.value !== n.trendIgnore.join(', ') && run(() => api.updateNiche(n.id, { trendIgnore: words(e.target.value) }))
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
          <div className="toolbar-row">
            <input
              value={newName}
              maxLength={40}
              placeholder={bi('New niche, e.g. Skin care', 'نيتش جديد، مثل: العناية بالبشرة')}
              aria-label={bi('New niche name', 'اسم النيتش الجديد')}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
            />
            <button type="button" className="btn primary" onClick={add} disabled={!newName.trim()}>
              {bi('+ Add niche', '+ إضافة نيتش')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
