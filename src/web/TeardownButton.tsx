import { useState } from 'react';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import { navigate } from './route.ts';

/** Reads one product page and opens its teardown. */
export function TeardownButton({ url, className = 'btn ghost small' }: { url: string; className?: string }) {
  const { bi } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const t = await api.teardown(url);
      navigate({ view: 'teardown', id: t.id });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <span className="teardown-button">
      <button
        className={className}
        onClick={start}
        disabled={busy}
        title={bi('Read this page and list what it does to sell', 'اقرأ هذه الصفحة واستخرج ما تفعله لإقناع المشتري')}
      >
        {busy ? bi('Reading page…', 'جارٍ قراءة الصفحة…') : bi('Check page', 'فحص الصفحة')}
      </button>
      {error && <span className="teardown-error small">{error}</span>}
    </span>
  );
}
