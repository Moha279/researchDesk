import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import {
  dirForLang,
  LANG_STORAGE_KEY,
  normalizeLang,
  translate,
  type Lang,
  type TranslationKey,
} from '../shared/i18n.ts';

interface I18nContextValue {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  setLang: (next: Lang) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /** Returns `ar` when language is Arabic, otherwise `en`. */
  bi: (en: string, ar: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  dir: 'ltr',
  setLang: () => {},
  t: (key, vars) => translate('en', key, vars),
  bi: (en) => en,
});

function readInitialLang(): Lang {
  try {
    if (typeof localStorage === 'undefined') return 'en';
    return normalizeLang(localStorage.getItem(LANG_STORAGE_KEY));
  } catch {
    return 'en';
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readInitialLang);
  const dir = dirForLang(lang);

  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.documentElement.dir = dir;
    }
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [lang, dir]);

  const setLang = useCallback((next: Lang) => setLangState(normalizeLang(next)), []);
  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );
  const bi = useCallback((en: string, ar: string) => (lang === 'ar' ? ar : en), [lang]);

  const value = useMemo(() => ({ lang, dir, setLang, t, bi }), [lang, dir, setLang, t, bi]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

/** English / العربية segmented switcher used in Settings. */
export function LangToggle() {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      className="lang-toggle"
      dir="ltr"
      role="group"
      aria-label={t('lang.switchLabel')}
    >
      <button
        type="button"
        className={lang === 'en' ? 'active' : ''}
        aria-pressed={lang === 'en'}
        onClick={() => setLang('en')}
      >
        {t('lang.en')}
      </button>
      <button
        type="button"
        className={lang === 'ar' ? 'active' : ''}
        aria-pressed={lang === 'ar'}
        onClick={() => setLang('ar')}
      >
        {t('lang.ar')}
      </button>
    </div>
  );
}
