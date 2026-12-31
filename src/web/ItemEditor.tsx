import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { api } from './api.ts';
import { invalidateStepTrailCache } from './StepTrail.tsx';
import { TagInput } from './TagInput.tsx';
import { NicheSelect } from './NicheSelect.tsx';
import { useValidNiche } from './niches-context.tsx';
import { niches, validNiche } from '../shared/niche-registry.ts';
import { useI18n } from './i18n.tsx';
import {
  localizeAdFormatLabel,
  localizeAwarenessLabel,
  localizeHookNote,
  localizeMarketName,
  localizeQuoteSourceLabel,
  localizeVoiceLabel,
} from '../shared/tools-ar.ts';
import {
  AD_AWARENESS,
  AD_FORMATS,
  MARKETS,
  QUOTE_SOURCES,
  type AdAwareness,
  type AdFormat,
  type AdPlatform,
  type Folder,
  type Item,
  type ItemDetails,
  type ItemType,
  type Niche,
  type QuoteSource,
} from '../shared/types.ts';
import { inspectHookLine, isColdAwareness } from '../shared/creative-matrix.ts';
import { VOICE_KINDS, type VoiceKind } from '../shared/voice.ts';

function safeImageSrc(src: string | null): string | null {
  if (!src) return null;
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(src)) return src;
  try {
    const u = new URL(src);
    return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'blob:' ? u.href : null;
  } catch {
    return null;
  }
}

export interface EditorDefaults {
  folderIds: number[];
  niche: Niche | null;
  // Fields filled in for a new item, e.g. when saving a shop from a search result.
  prefill?: Partial<Pick<Item, 'type' | 'title' | 'url' | 'imageUrl' | 'details'>>;
}

interface Props {
  item: Item | null; // null = adding a new item
  defaults: EditorDefaults;
  folders: Folder[];
  productKeyword?: string;
  onClose: () => void;
  onSaved: () => void;
}

interface Draft {
  type: ItemType;
  title: string;
  url: string;
  imageUrl: string;
  niche: Niche | null;
  notes: string;
  rating: number | null;
  tags: string[];
  folderIds: number[];
  platform: AdPlatform | '';
  format: AdFormat | '';
  awareness: AdAwareness | '';
  angle: string;
  persona: string;
  hookText: string;
  advertiser: string;
  cta: string;
  firstSeen: string;
  countries: string[];
  otherCountries: string;
  landingUrl: string;
  adCopy: string;
  domain: string;
  shopDomain: string;
  price: string;
  currency: string;
  quoteText: string;
  kinds: VoiceKind[];
  source: QuoteSource | '';
  topic: string;
}

const TYPE_OPTIONS: { value: ItemType; label: string; hint: string }[] = [
  { value: 'ad', label: 'Ad', hint: 'A creative you want to learn from' },
  { value: 'shop', label: 'Shop', hint: 'A competitor store to watch' },
  { value: 'product', label: 'Product', hint: 'A product idea or best seller' },
];

const MARKET_NAMES: Record<string, string> = { US: 'US', GB: 'UK', DE: 'Germany', CA: 'Canada', AU: 'Australia', NZ: 'NZ' };

function toDraft(item: Item | null, defaults: Props['defaults']): Draft {
  const prefill = item ? undefined : defaults.prefill;
  const d: ItemDetails = item?.details ?? prefill?.details ?? {};
  const countries = d.countries ?? [];
  return {
    type: item?.type ?? prefill?.type ?? 'ad',
    title: item?.title ?? prefill?.title ?? '',
    url: item?.url ?? prefill?.url ?? '',
    imageUrl: item?.imageUrl ?? prefill?.imageUrl ?? '',
    niche: validNiche(item ? item.niche : defaults.niche, niches(), niches().length > 0),
    notes: item?.notes ?? '',
    rating: item?.rating ?? null,
    tags: item?.tags ?? [],
    folderIds: item?.folderIds ?? defaults.folderIds,
    platform: d.platform ?? (item ? '' : 'meta'),
    format: d.format ?? '',
    awareness: d.awareness ?? '',
    angle: d.angle ?? '',
    persona: d.persona ?? '',
    hookText: d.hookText ?? '',
    advertiser: d.advertiser ?? '',
    cta: d.cta ?? '',
    firstSeen: d.firstSeen ?? '',
    countries: countries.filter((c) => (MARKETS as readonly string[]).includes(c)),
    otherCountries: countries.filter((c) => !(MARKETS as readonly string[]).includes(c)).join(', '),
    landingUrl: d.landingUrl ?? '',
    adCopy: d.adCopy ?? '',
    domain: d.domain ?? '',
    shopDomain: d.shopDomain ?? '',
    price: d.price === undefined ? '' : String(d.price),
    currency: d.currency ?? '',
    quoteText: d.quoteText ?? '',
    kinds: d.kinds ?? [],
    source: d.source ?? '',
    topic: d.topic ?? '',
  };
}

function detailsFrom(draft: Draft): ItemDetails {
  if (draft.type === 'ad') {
    const others = draft.otherCountries
      .split(/[,\s]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    return {
      platform: draft.platform || undefined,
      format: draft.format || undefined,
      awareness: draft.awareness || undefined,
      angle: draft.angle,
      persona: draft.persona,
      hookText: draft.hookText,
      advertiser: draft.advertiser,
      cta: draft.cta,
      firstSeen: draft.firstSeen || undefined,
      countries: [...draft.countries, ...others],
      landingUrl: draft.landingUrl || undefined,
      adCopy: draft.adCopy,
    };
  }
  if (draft.type === 'shop') return { domain: draft.domain };
  if (draft.type === 'quote') {
    return { quoteText: draft.quoteText, kinds: draft.kinds, source: draft.source || undefined, topic: draft.topic };
  }
  return {
    shopDomain: draft.shopDomain,
    price: draft.price.trim() === '' ? undefined : Number(draft.price),
    currency: draft.currency,
  };
}

export function ItemEditor({ item, defaults, folders, productKeyword = '', onClose, onSaved }: Props) {
  const { lang, bi } = useI18n();
  const typeOptions = TYPE_OPTIONS.map((t) => ({
    ...t,
    label: t.value === 'ad' ? bi('Ad', 'إعلان') : t.value === 'shop' ? bi('Shop', 'متجر') : bi('Product', 'منتج'),
    hint:
      t.value === 'ad'
        ? bi('A creative you want to learn from', 'إعلان تريد التعلّم منه')
        : t.value === 'shop'
          ? bi('A competitor store to watch', 'متجر منافس تريد متابعته')
          : bi('A product idea or best seller', 'فكرة منتج أو منتج الأكثر مبيعًا'),
  }));
  const initial = useMemo(() => toDraft(item, defaults), [item, defaults]);
  const [draft, setDraft] = useState<Draft>(initial);
  const setDraftNiche = useCallback((niche: number | null) => setDraft((d) => ({ ...d, niche })), []);
  useValidNiche<number | null>(draft.niche, setDraftNiche);
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  const dirty = pendingImage !== null || JSON.stringify(draft) !== JSON.stringify(initial);

  // Image waits in the browser until Save, so cancelling leaves no stray upload.
  const chooseImage = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(bi('That file is not an image.', 'هذا الملف ليس صورة.'));
      return;
    }
    setError(null);
    setPendingImage(file);
  };

  useEffect(() => {
    if (!pendingImage) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingImage);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingImage]);

  // Ctrl+V anywhere in the dialog pastes a screenshot.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        chooseImage(file);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const close = () => {
    if (!dirty || window.confirm(bi('Discard your changes?', 'هل تريد تجاهل تغييراتك؟'))) onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.info-card, .help-card, .copy-dialog, .palette-modal')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const imageUrl = pendingImage ? await api.upload(pendingImage) : draft.imageUrl.trim() || null;
      if (!mountedRef.current) return;
      const fields = {
        title: draft.type === 'quote' ? '' : draft.title,
        url: draft.url.trim() || null,
        imageUrl,
        niche: draft.niche,
        notes: draft.notes,
        rating: draft.rating,
        tags: draft.tags,
        folderIds: draft.folderIds,
        details: detailsFrom(draft),
      };
      if (item) await api.updateItem(item.id, fields);
      else await api.createItem({ type: draft.type, ...fields });
      if (!mountedRef.current) return;
      invalidateStepTrailCache();
      onSaved();
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!item || !window.confirm(bi(`Delete "${item.title}"? This cannot be undone.`, `حذف "${item.title}"؟ لا يمكن التراجع عن ذلك.`))) return;
    setSaving(true);
    setError(null);
    try {
      await api.deleteItem(item.id);
      if (!mountedRef.current) return;
      invalidateStepTrailCache();
      onSaved();
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    chooseImage(e.dataTransfer.files[0]);
  };

  const shownImage = preview ?? safeImageSrc(draft.imageUrl.trim() || null);
  const visibleFolders = folders.filter((f) => !f.archived || draft.folderIds.includes(f.id));
  const coldHook = isColdAwareness(draft.awareness || undefined);
  const hookCheck = draft.hookText.trim() && coldHook ? inspectHookLine(draft.hookText, productKeyword) : null;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <header className="dialog-head">
          <h2 id="editor-title">{item ? bi('Edit item', 'تعديل العنصر') : bi('Add item', 'إضافة عنصر')}</h2>
          <button type="button" className="btn ghost" onClick={close} aria-label={bi('Close', 'إغلاق')}>
            ✕
          </button>
        </header>

        <div className="dialog-body">
          {!item && (
            <div className="type-picker" role="radiogroup" aria-label={bi('What are you saving?', 'ماذا تريد حفظه؟')}>
              {typeOptions.map((t) => (
                <button
                  type="button"
                  key={t.value}
                  role="radio"
                  aria-label={t.label}
                  aria-checked={draft.type === t.value}
                  className={draft.type === t.value ? 'active' : ''}
                  onClick={() => set('type', t.value)}
                >
                  <strong>{t.label}</strong>
                  <span>{t.hint}</span>
                </button>
              ))}
            </div>
          )}

          <div className="editor-columns">
            <div className="editor-left">
              <div
                className={`dropzone ${dragging ? 'dragging' : ''} ${shownImage ? 'has-image' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                {shownImage ? (
                  <img src={shownImage} alt={bi('Saved screenshot', 'لقطة شاشة محفوظة')} />
                ) : (
                  <p>
                    {bi('Paste a screenshot (Ctrl+V)', 'الصق لقطة شاشة (Ctrl+V)')}
                    <br />
                    {bi('or drop an image here', 'أو اسحب صورة وأفلتها هنا')}
                  </p>
                )}
              </div>
              <div className="row-actions">
                <button type="button" className="btn small" onClick={() => fileInput.current?.click()}>
                  {bi('Choose image…', 'اختيار صورة…')}
                </button>
                {shownImage && (
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => {
                      setPendingImage(null);
                      set('imageUrl', '');
                    }}
                  >
                    {bi('Remove image', 'إزالة الصورة')}
                  </button>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  onChange={(e) => chooseImage(e.target.files?.[0])}
                />
              </div>
              {!pendingImage && (
                <Field label={bi('…or image link', '…أو رابط الصورة')}>
                  <input
                    value={draft.imageUrl.startsWith('/uploads/') ? '' : draft.imageUrl}
                    placeholder="https://…"
                    onChange={(e) => set('imageUrl', e.target.value)}
                  />
                </Field>
              )}

              <Field label={bi('Rating', 'التقييم')} group>
                <div className="rating-input">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      className={draft.rating !== null && n <= draft.rating ? 'on' : ''}
                      aria-label={bi(
                        `${n} star${n > 1 ? 's' : ''}`,
                        n === 1 ? 'نجمة واحدة' : n === 2 ? 'نجمتان' : `${n} نجوم`,
                      )}
                      onClick={() => set('rating', draft.rating === n ? null : n)}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </Field>

              <Field label={bi('Folders', 'المجلدات')} group>
                <div className="folder-checks">
                  {visibleFolders.length === 0 && <span className="muted">{bi('No folders yet.', 'لا توجد مجلدات بعد.')}</span>}
                  {orderTree(visibleFolders).map(({ folder, depth }) => (
                    <label key={folder.id} style={{ paddingInlineStart: depth * 14 }}>
                      <input
                        type="checkbox"
                        checked={draft.folderIds.includes(folder.id)}
                        onChange={(e) =>
                          set(
                            'folderIds',
                            e.target.checked
                              ? [...draft.folderIds, folder.id]
                              : draft.folderIds.filter((id) => id !== folder.id),
                          )
                        }
                      />
                      {folder.name}
                    </label>
                  ))}
                </div>
              </Field>
            </div>

            <div className="editor-right">
              {draft.type !== 'quote' && (
              <Field
                label={
                  draft.type === 'shop'
                    ? bi('Shop name (optional, defaults to domain)', 'اسم المتجر (اختياري، الافتراضي هو الدومين)')
                    : bi('Title', 'العنوان')
                }
              >
                <input
                  autoFocus
                  value={draft.title}
                  maxLength={300}
                  placeholder={
                    draft.type === 'ad'
                      ? bi('e.g. Senior dog chew – vet authority hook', 'مثال: مضغ للكلاب الكبيرة – افتتاحية بيطري')
                      : draft.type === 'shop'
                        ? bi('e.g. Calm Paws', 'مثال: Calm Paws')
                        : bi('e.g. Liver detox capsules', 'مثال: كبسولات دعم الكبد')
                  }
                  onChange={(e) => set('title', e.target.value)}
                />
              </Field>
              )}

              <div className="field-row">
                <Field
                  label={
                    draft.type === 'ad'
                      ? bi('Ad link (Ad Library, TikTok…)', 'رابط الإعلان (مكتبة الإعلانات، TikTok…)')
                      : draft.type === 'shop'
                        ? bi('Shop link', 'رابط المتجر')
                        : draft.type === 'quote'
                          ? bi('Where it is from (link)', 'مصدر الاقتباس (رابط)')
                          : bi('Product link', 'رابط المنتج')
                  }
                >
                  <input value={draft.url} placeholder="https://…" onChange={(e) => set('url', e.target.value)} />
                </Field>
                {item?.url && (
                  <a className="btn small open-link" href={item.url} target="_blank" rel="noreferrer noopener">
                    {bi('Open ↗', 'فتح ↗')}
                  </a>
                )}
              </div>

              <Field label={bi('Niche', 'النيتش')}>
                <NicheSelect value={draft.niche} anyLabel="—" label={bi('Niche', 'النيتش')} onChange={(v) => set('niche', typeof v === 'number' ? v : null)} />
              </Field>

              {draft.type === 'ad' && (
                <>
                  <div className="field-grid">
                    <Field label={bi('Platform', 'المنصة')}>
                      <select value={draft.platform} onChange={(e) => set('platform', e.target.value as AdPlatform | '')}>
                        <option value="">—</option>
                        <option value="meta">Meta (FB/IG)</option>
                        <option value="tiktok">TikTok</option>
                        <option value="other">{bi('Other', 'أخرى')}</option>
                      </select>
                    </Field>
                    <Field label={bi('Format', 'التنسيق')}>
                      <select value={draft.format} onChange={(e) => set('format', e.target.value as AdFormat | '')}>
                        <option value="">—</option>
                        {AD_FORMATS.map((f) => (
                          <option key={f} value={f}>
                            {localizeAdFormatLabel(f, lang)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={bi('Awareness stage', 'مرحلة الوعي')}>
                      <select value={draft.awareness} onChange={(e) => set('awareness', e.target.value as AdAwareness | '')}>
                        <option value="">—</option>
                        {AD_AWARENESS.map((aw) => (
                          <option key={aw} value={aw}>
                            {localizeAwarenessLabel(aw, lang)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={bi('Target persona', 'الفئة المستهدفة')}>
                      <input value={draft.persona} placeholder={bi('e.g. Busy Dad (Self-Buyer)', 'مثال: أب مشغول (مشتري لنفسه)')} onChange={(e) => set('persona', e.target.value)} />
                    </Field>
                    <Field label={bi('Angle / theme', 'الزاوية / الفكرة')}>
                      <input value={draft.angle} placeholder={bi('e.g. 3 AM wakeup root cause', 'مثال: السبب الجذري للاستيقاظ 3 فجرًا')} onChange={(e) => set('angle', e.target.value)} />
                    </Field>
                    <Field label={bi('Advertiser / brand', 'المُعلِن / البراند')}>
                      <input value={draft.advertiser} onChange={(e) => set('advertiser', e.target.value)} />
                    </Field>
                    <Field label={bi('Call to action', 'الدعوة لاتخاذ إجراء')}>
                      <input value={draft.cta} placeholder={bi('Shop now', 'تسوّق الآن')} onChange={(e) => set('cta', e.target.value)} />
                    </Field>
                    <Field label={bi('First seen', 'أول ظهور')}>
                      <input type="date" value={draft.firstSeen} onChange={(e) => set('firstSeen', e.target.value)} />
                    </Field>
                    <Field label={bi('Landing page', 'صفحة الهبوط')}>
                      <input
                        value={draft.landingUrl}
                        placeholder="https://…"
                        onChange={(e) => set('landingUrl', e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label={bi('Countries', 'الدول')} group>
                    <div className="toggle-chips">
                      {MARKETS.map((code) => {
                        const on = draft.countries.includes(code);
                        return (
                          <button
                            type="button"
                            key={code}
                            aria-pressed={on}
                            className={on ? 'on' : ''}
                            onClick={() =>
                              set('countries', on ? draft.countries.filter((c) => c !== code) : [...draft.countries, code])
                            }
                          >
                            {localizeMarketName(code, MARKET_NAMES[code], lang)}
                          </button>
                        );
                      })}
                      <input
                        className="other-countries"
                        value={draft.otherCountries}
                        placeholder={bi('Other codes: FR, NL', 'رموز أخرى: FR, NL')}
                        onChange={(e) => set('otherCountries', e.target.value)}
                      />
                    </div>
                  </Field>
                  <Field label={bi('Opening hook (Line 1)', 'الافتتاحية (السطر الأول)')}>
                    <input
                      value={draft.hookText}
                      placeholder={bi('Cold line-1 hook (do NOT name the product yet)', 'افتتاحية باردة للسطر الأول (لا تذكر المنتج بعد)')}
                      onChange={(e) => set('hookText', e.target.value)}
                    />
                    {draft.hookText.trim() && (
                      hookCheck ? (
                        <p className={`muted small ${hookCheck.leaksProduct ? 'bad-text' : ''}`} style={{ marginTop: 4 }}>
                          {localizeHookNote(hookCheck, true, lang)}
                        </p>
                      ) : (
                        <p className="muted small" style={{ marginTop: 4 }}>
                          {bi(
                            'Warm/retarget stage — naming the product in Line 1 is fine here.',
                            'مرحلة دافئة/إعادة استهداف — لا بأس بذكر المنتج في السطر الأول هنا.',
                          )}
                        </p>
                      )
                    )}
                  </Field>
                  <Field label={bi('Ad copy', 'نص الإعلان')}>
                    <textarea
                      rows={5}
                      value={draft.adCopy}
                      placeholder={bi('Paste the primary text, headline and hook', 'الصق النص الأساسي والعنوان والافتتاحية')}
                      onChange={(e) => set('adCopy', e.target.value)}
                    />
                  </Field>
                </>
              )}

              {draft.type === 'quote' && (
                <>
                  <Field label={bi('What the customer said', 'ما قاله العميل')}>
                    <textarea autoFocus rows={4} value={draft.quoteText} onChange={(e) => set('quoteText', e.target.value)} />
                  </Field>
                  <Field label={bi('Kind', 'التصنيف')} group>
                    <div className="toggle-chips">
                      {VOICE_KINDS.map((k) => {
                        const on = draft.kinds.includes(k);
                        return (
                          <button
                            type="button"
                            key={k}
                            aria-pressed={on}
                            className={on ? 'on' : ''}
                            onClick={() => set('kinds', VOICE_KINDS.filter((x) => (x === k ? !on : draft.kinds.includes(x))))}
                          >
                            {localizeVoiceLabel(k, lang)}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                  <div className="field-grid">
                    <Field label={bi('Source', 'المصدر')}>
                      <select value={draft.source} onChange={(e) => set('source', e.target.value as QuoteSource | '')}>
                        <option value="">—</option>
                        {QUOTE_SOURCES.map((x) => (
                          <option key={x} value={x}>
                            {localizeQuoteSourceLabel(x, lang)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={bi('Product or topic', 'المنتج أو الموضوع')}>
                      <input value={draft.topic} onChange={(e) => set('topic', e.target.value)} />
                    </Field>
                  </div>
                </>
              )}

              {draft.type === 'shop' && (
                <Field label={bi('Domain (filled from the link if empty)', 'الدومين (يُملأ من الرابط إذا تُرك فارغًا)')}>
                  <input value={draft.domain} placeholder="example.com" onChange={(e) => set('domain', e.target.value)} />
                </Field>
              )}

              {draft.type === 'product' && (
                <div className="field-grid">
                  <Field label={bi('Price', 'السعر')}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.price}
                      onChange={(e) => set('price', e.target.value)}
                    />
                  </Field>
                  <Field label={bi('Currency', 'العملة')}>
                    <input
                      value={draft.currency}
                      maxLength={3}
                      placeholder="USD"
                      onChange={(e) => set('currency', e.target.value.toUpperCase())}
                    />
                  </Field>
                  <Field label={bi('Sold by (shop domain)', 'يُباع لدى (دومين المتجر)')}>
                    <input
                      value={draft.shopDomain}
                      placeholder="example.com"
                      onChange={(e) => set('shopDomain', e.target.value)}
                    />
                  </Field>
                </div>
              )}

              <Field label={bi('Tags', 'الوسوم')} group>
                <TagInput value={draft.tags} niche={draft.niche} onChange={(tags) => set('tags', tags)} />
              </Field>

              <Field label={bi('Notes', 'الملاحظات')}>
                <textarea
                  // Long study notes open in a box tall enough to read.
                  rows={draft.notes.length > 600 ? 20 : 4}
                  value={draft.notes}
                  placeholder={bi('Hook, angle, offer, why it works, what to test…', 'الافتتاحية، الزاوية، العرض، سبب النجاح، ما يجب اختباره…')}
                  onChange={(e) => set('notes', e.target.value)}
                />
              </Field>
            </div>
          </div>
        </div>

        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}

        <footer className="dialog-foot">
          {item && (
            <button type="button" className="btn danger-ghost" onClick={remove} disabled={saving}>
              {bi('Delete', 'حذف')}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={close}>
            {bi('Cancel', 'إلغاء')}
          </button>
          <button type="button" className="btn primary" onClick={save} disabled={saving}>
            {saving ? bi('Saving…', 'جارٍ الحفظ…') : item ? bi('Save changes', 'حفظ التغييرات') : bi('Save item', 'حفظ العنصر')}
          </button>
        </footer>
      </div>
    </div>
  );
}

/** A labelled input. Use group for several controls (buttons, checkboxes) under one label. */
function Field({ label, group, children }: { label: string; group?: boolean; children: ReactNode }) {
  if (group) {
    return (
      <div className="field" role="group" aria-label={label}>
        <span className="field-label">{label}</span>
        {children}
      </div>
    );
  }
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

/** Folders in tree order with their depth, for the indented checkbox list. */
function orderTree(folders: Folder[]): { folder: Folder; depth: number }[] {
  const ids = new Set(folders.map((f) => f.id));
  const out: { folder: Folder; depth: number }[] = [];
  const walk = (parentId: number | null, depth: number) => {
    for (const f of folders) {
      // Folders whose parent is hidden (archived) show at the top level.
      const effectiveParent = f.parentId !== null && ids.has(f.parentId) ? f.parentId : null;
      if (effectiveParent === parentId) {
        out.push({ folder: f, depth });
        walk(f.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  return out;
}
