import { useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import type { BackupStatus as Status } from '../shared/backup.ts';

const BACKUP_EVENT = 'research-desk:backup-status';

/** "today 09:12", "yesterday 18:40", "12 Oct 09:00". */
function whenText(iso: string, t: ReturnType<typeof useI18n>['t'], lang: 'en' | 'ar'): string {
  const d = new Date(iso);
  const locale = lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB';
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t('backup.today', { time });
  if (d.toDateString() === yesterday.toDateString()) return t('backup.yesterday', { time });
  return `${d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} ${time}`;
}

function useBackupPolling() {
  const [status, setStatus] = useState<Status | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    const load = () =>
      api
        .backupStatus()
        .then((s) => {
          if (active && mountedRef.current) setStatus(s);
        })
        .catch(() => {});
    const onUpdated = (e: Event) => {
      const next = (e as CustomEvent<Status>).detail;
      if (next && mountedRef.current) setStatus(next);
    };
    load();
    // The automatic backup runs a few seconds after the app starts; pick it up without a reload.
    const soon = setTimeout(load, 10_000);
    const timer = setInterval(load, 5 * 60 * 1000);
    window.addEventListener(BACKUP_EVENT, onUpdated);
    return () => {
      active = false;
      mountedRef.current = false;
      clearTimeout(soon);
      clearInterval(timer);
      window.removeEventListener(BACKUP_EVENT, onUpdated);
    };
  }, []);

  return { status, setStatus, mountedRef };
}

/** Backup details and "Back up now" control rendered in Settings -> Data. */
export function BackupStatus() {
  const { lang, t } = useI18n();
  const { status, setStatus, mountedRef } = useBackupPolling();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backupNow = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.backupNow();
      if (mountedRef.current) setStatus(next);
      window.dispatchEvent(new CustomEvent<Status>(BACKUP_EVENT, { detail: next }));
    } catch (e) {
      if (mountedRef.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const problem = error ?? status?.lastError ?? null;
  return (
    <div className="settings-data-body">
      {problem && (
        <p className="settings-backup-error" role="alert">
          {problem}
        </p>
      )}
      <p className="settings-data-line">
        <span>{t('backup.last')}</span>{' '}
        <strong>{status?.lastBackupAt ? whenText(status.lastBackupAt, t, lang) : t('backup.noneYet')}</strong>
      </p>
      {status?.folder && (
        <p className="settings-data-line muted small">
          <span>{t('backup.folder')}</span>{' '}
          <code className="settings-path" dir="ltr">
            {status.folder}
          </code>
        </p>
      )}
      <div className="settings-actions">
        <button type="button" className="btn" onClick={backupNow} disabled={busy}>
          {busy ? t('backup.saving') : t('backup.now')}
        </button>
      </div>
    </div>
  );
}

/** Red sidebar alert shown only when the latest backup failed; opens Settings -> Data. */
export function BackupAlert({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  const { status } = useBackupPolling();
  if (!status?.lastError) return null;
  return (
    <button
      type="button"
      className="nav-row sidebar-backup-error"
      title={status.lastError}
      onClick={onOpen}
    >
      <span className="nav-icon" aria-hidden="true">!</span>
      <span>{t('backup.failedSidebar')}</span>
    </button>
  );
}
