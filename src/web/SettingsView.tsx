import { useEffect } from 'react';
import { BackupStatus } from './BackupStatus.tsx';
import { ConnectAi } from './ConnectAi.tsx';
import { Heading } from './Help.tsx';
import { LangToggle, useI18n } from './i18n.tsx';
import { useNiches } from './niches-context.tsx';
import { useTheme } from './theme.ts';
import type { ThemeMode } from '../shared/theme.ts';
import type { SettingsSection } from './route.ts';

const SCREEN_MODES: readonly { mode: ThemeMode; key: 'settings.screen.system' | 'settings.screen.light' | 'settings.screen.dark' }[] = [
  { mode: 'system', key: 'settings.screen.system' },
  { mode: 'light', key: 'settings.screen.light' },
  { mode: 'dark', key: 'settings.screen.dark' },
];

const ABOUT_POINTS = ['about.study', 'about.find', 'about.follow', 'about.plan'] as const;

export function SettingsView({
  section,
  onStartTour,
}: {
  section?: SettingsSection;
  onStartTour: () => void;
}) {
  const { t } = useI18n();
  const { mode, setMode } = useTheme();
  const { manage: manageNiches } = useNiches();

  useEffect(() => {
    if (!section) return;
    const el = document.getElementById(`settings-${section}`);
    if (!el) return;
    const heading = el.querySelector<HTMLElement>('h2');
    heading?.focus({ preventScroll: true });
    // Codes and backup load late and push the section down, so keep it in place for the first second.
    const observer = new ResizeObserver(() => el.scrollIntoView({ behavior: 'auto', block: 'start' }));
    observer.observe(el.parentElement ?? el);
    const timer = setTimeout(() => observer.disconnect(), 1000);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [section]);

  return (
    <main className="main settings-page">
      <header className="toolbar">
        <div className="toolbar-row">
          <Heading level={1} help="settings" className="title">
            {t('settings.title')}
          </Heading>
        </div>
        <p className="muted small">{t('settings.subtitle')}</p>
      </header>

      <section id="settings-general" className="panel settings-section">
        <Heading level={2} help="settings-general" tabIndex={-1}>
          {t('settings.general.title')}
        </Heading>
        <div className="settings-list">
          <div className="settings-row">
            <span className="settings-label">{t('settings.language')}</span>
            <LangToggle />
          </div>
          <div className="settings-row">
            <span className="settings-label">{t('settings.screen')}</span>
            <div
              className="lang-toggle settings-mode-group"
              role="group"
              aria-label={t('settings.screenLabel')}
            >
              {SCREEN_MODES.map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  className={mode === opt.mode ? 'active' : ''}
                  aria-pressed={mode === opt.mode}
                  onClick={() => setMode(opt.mode)}
                >
                  {t(opt.key)}
                </button>
              ))}
            </div>
          </div>
          <div className="settings-row">
            <span className="settings-label">{t('settings.tour')}</span>
            <button type="button" className="btn" onClick={onStartTour}>
              {t('settings.replayTour')}
            </button>
          </div>
        </div>
      </section>

      <section id="settings-ai" className="panel settings-section">
        <Heading level={2} help="connect-ai" tabIndex={-1}>
          {t('settings.ai.title')}
        </Heading>
        <ConnectAi initialOpen={section === 'ai'} />
      </section>

      <section id="settings-data" className="panel settings-section">
        <Heading level={2} help="backup" tabIndex={-1}>
          {t('settings.data.title')}
        </Heading>
        <BackupStatus />
      </section>

      <section id="settings-niches" className="panel settings-section">
        <Heading level={2} help="niche" tabIndex={-1}>
          {t('settings.niches.title')}
        </Heading>
        <p className="muted small">{t('settings.niches.desc')}</p>
        <div className="settings-actions">
          <button type="button" className="btn" onClick={manageNiches}>
            {t('settings.niches.manage')}
          </button>
        </div>
      </section>

      <section id="settings-about" className="panel settings-section">
        <Heading level={2} help="about" tabIndex={-1}>
          {t('about.title')}
        </Heading>
        <p>{t('about.what')}</p>
        <ul className="about-list">
          {ABOUT_POINTS.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <p className="muted small">{t('about.private')}</p>
        <p className="muted small">{t('about.limit')}</p>
        <div className="settings-actions">
          <a className="btn" href="#/guide">
            {t('nav.guide')}
          </a>
        </div>
      </section>
    </main>
  );
}
