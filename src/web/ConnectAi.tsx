import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from './api.ts';
import { CopyButton } from './CopyButton.tsx';
import { useI18n } from './i18n.tsx';
import { PageTabs } from './PageTabs.tsx';
import { formatRelativeTime } from '../shared/i18n.ts';
import {
  buildAgentPrompt,
  buildClaudeCodeCommand,
  buildMcpHttpConfig,
  buildMcpStdioConfig,
  type McpCode,
} from '../shared/mcp.ts';

type SetupTab = 'claude' | 'other' | 'agent';

/** Connect AI section in Settings: create named MCP codes, copy setup once, and disconnect codes. */
export function ConnectAi({ initialOpen = false }: { initialOpen?: boolean }) {
  const { lang, t } = useI18n();
  const [formOpen, setFormOpen] = useState(initialOpen);
  const [label, setLabel] = useState(() => t('ai.defaultName'));
  const prevDefaultNameRef = useRef(t('ai.defaultName'));
  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const openBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (initialOpen) setFormOpen(true);
  }, [initialOpen]);

  useEffect(() => {
    if (formOpen && !prevOpenRef.current) {
      prevOpenRef.current = true;
      const raf = requestAnimationFrame(() => nameInputRef.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(raf);
    }
    prevOpenRef.current = formOpen;
  }, [formOpen]);

  useEffect(() => {
    const nextDefault = t('ai.defaultName');
    const prevDefault = prevDefaultNameRef.current;
    if (nextDefault !== prevDefault) {
      setLabel((cur) => (cur === prevDefault ? nextDefault : cur));
      prevDefaultNameRef.current = nextDefault;
    }
  }, [lang, t]);
  const [canSave, setCanSave] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Plain token exists only here in component memory; cleared on Done or leaving the page.
  const [created, setCreated] = useState<{ code: McpCode; token: string; projectRoot: string } | null>(null);
  const [tab, setTab] = useState<SetupTab>('claude');

  const [codes, setCodes] = useState<McpCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteErrors, setDeleteErrors] = useState<Record<number, string>>({});

  const mountedRef = useRef(true);
  const createdBoxRef = useRef<HTMLDivElement>(null);
  const listSectionRef = useRef<HTMLDivElement>(null);
  const confirmYesRef = useRef<HTMLButtonElement>(null);
  const disconnectBtnRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'http://127.0.0.1:5317';

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await api.mcpCodes();
      if (mountedRef.current) setCodes(list);
    } catch (e) {
      if (mountedRef.current) setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadCodes();
    return () => {
      mountedRef.current = false;
    };
  }, [loadCodes]);

  useEffect(() => {
    if (created) {
      createdBoxRef.current?.focus();
    }
  }, [created]);

  useEffect(() => {
    if (confirmId !== null) {
      confirmYesRef.current?.focus();
    }
  }, [confirmId]);

  const claudeCommand = useMemo(
    () => (created ? buildClaudeCodeCommand(origin, created.token) : ''),
    [origin, created],
  );
  const httpConfig = useMemo(
    () => (created ? buildMcpHttpConfig(origin, created.token) : ''),
    [origin, created],
  );
  const stdioConfig = useMemo(
    () => (created ? buildMcpStdioConfig(created.token, created.projectRoot) : ''),
    [created],
  );
  const agentPrompt = useMemo(
    () => (created ? buildAgentPrompt(origin, created.token, lang) : ''),
    [origin, created, lang],
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const res = await api.createMcpCode({ label, canSave });
      if (!mountedRef.current) return;
      setCreated(res);
      setFormOpen(false);
      setTab('claude');
      setCodes((prev) => [res.code, ...prev]);
      setLabel(t('ai.defaultName'));
      setCanSave(false);
    } catch (err) {
      if (mountedRef.current) setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setCreating(false);
    }
  };

  const handleDone = () => {
    setCreated(null);
    window.setTimeout(() => {
      if (listSectionRef.current) listSectionRef.current.focus();
      else openBtnRef.current?.focus();
    }, 0);
  };

  const closeForm = () => {
    setFormOpen(false);
    setCreateError(null);
    window.setTimeout(() => openBtnRef.current?.focus(), 0);
  };

  const startConfirm = (id: number) => {
    setDeleteErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setConfirmId(id);
  };

  const cancelConfirm = (id: number) => {
    setConfirmId(null);
    window.setTimeout(() => disconnectBtnRefs.current[id]?.focus(), 0);
  };

  const handleDisconnect = async (id: number) => {
    setDeletingId(id);
    setDeleteErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      await api.deleteMcpCode(id);
      if (!mountedRef.current) return;
      setCodes((prev) => prev.filter((c) => c.id !== id));
      setConfirmId(null);
      setCreated((prev) => (prev?.code.id === id ? null : prev));
      window.setTimeout(() => listSectionRef.current?.focus(), 0);
    } catch (err) {
      if (mountedRef.current) {
        const msg = err instanceof Error ? err.message : String(err);
        setDeleteErrors((prev) => ({ ...prev, [id]: msg }));
      }
    } finally {
      if (mountedRef.current) setDeletingId(null);
    }
  };

  return (
    <div className="ai-connect">
      <p className="muted small ai-intro">{t('ai.intro')}</p>

      {!formOpen ? (
        <div className="settings-actions">
          <button ref={openBtnRef} type="button" className="btn" onClick={() => setFormOpen(true)}>
            {t('ai.openBtn')}
          </button>
        </div>
      ) : (
        <form className="ai-form" onSubmit={handleCreate}>
          <div className="ai-field">
            <label htmlFor="ai-code-name" className="ai-field-label">
              {t('ai.nameLabel')}
            </label>
            <input
              ref={nameInputRef}
              id="ai-code-name"
              type="text"
              value={label}
              maxLength={80}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          <fieldset className="ai-perm-group">
            <legend className="ai-field-label">{t('ai.permLabel')}</legend>
            <label className={`ai-radio-option${!canSave ? ' selected' : ''}`}>
              <input
                type="radio"
                name="ai-permission"
                value="research"
                checked={!canSave}
                onChange={() => setCanSave(false)}
              />
              <span className="ai-radio-copy">
                <strong>{t('ai.perm.research')}</strong>
                <span className="muted small">{t('ai.perm.researchDesc')}</span>
              </span>
            </label>
            <label className={`ai-radio-option${canSave ? ' selected' : ''}`}>
              <input
                type="radio"
                name="ai-permission"
                value="save"
                checked={canSave}
                onChange={() => setCanSave(true)}
              />
              <span className="ai-radio-copy">
                <strong>{t('ai.perm.save')}</strong>
                <span className="muted small">{t('ai.perm.saveDesc')}</span>
              </span>
            </label>
          </fieldset>

          <div className="ai-form-actions">
            <button type="submit" className="btn primary" disabled={creating}>
              {creating ? t('ai.creating') : t('ai.create')}
            </button>
            <button type="button" className="btn ghost" disabled={creating} onClick={closeForm}>
              {t('ai.cancel')}
            </button>
            {createError && (
              <span className="ai-inline-error" role="alert">
                {createError}
              </span>
            )}
          </div>
        </form>
      )}

      {created && (
        <div
          className="ai-created-box"
          ref={createdBoxRef}
          tabIndex={-1}
          role="region"
          aria-label={t('ai.onceWarning')}
        >
          <div className="ai-created-head">
            <div>
              <strong>{t('ai.onceWarning')}</strong>
              <p className="muted small">{t('ai.onceHint')}</p>
            </div>
            <button type="button" className="btn small" onClick={handleDone}>
              {t('ai.done')}
            </button>
          </div>

          <PageTabs
            id="ai"
            level={2}
            label={t('ai.tabsLabel')}
            tabs={[
              ['claude', t('ai.tab.claudeCode')],
              ['other', t('ai.tab.otherApps')],
              ['agent', t('ai.tab.anyAgent')],
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'claude' ? (
            <div key="claude" id="ai-panel-claude" role="tabpanel" aria-labelledby="ai-tab-claude" className="ai-tab-panel">
              <div className="ai-block-head">
                <span className="small">{t('ai.commandLabel')}</span>
                <CopyButton
                  label={t('ai.copyCommand')}
                  doneLabel={t('ai.copied')}
                  className="btn small"
                  text={() => claudeCommand}
                />
              </div>
              <pre className="ai-code-block" dir="ltr">
                {claudeCommand}
              </pre>
            </div>
          ) : tab === 'other' ? (
            <div key="other" id="ai-panel-other" role="tabpanel" aria-labelledby="ai-tab-other" className="ai-tab-panel">
              <div className="ai-config-group">
                <div className="ai-block-head">
                  <span className="small">{t('ai.httpLabel')}</span>
                  <CopyButton
                    label={t('ai.copyHttp')}
                    doneLabel={t('ai.copied')}
                    className="btn small"
                    text={() => httpConfig}
                  />
                </div>
                <pre className="ai-code-block" dir="ltr">
                  {httpConfig}
                </pre>
              </div>
              <div className="ai-config-group">
                <div className="ai-block-head">
                  <span className="small">{t('ai.desktopLabel')}</span>
                  <CopyButton
                    label={t('ai.copyDesktop')}
                    doneLabel={t('ai.copied')}
                    className="btn small"
                    text={() => stdioConfig}
                  />
                </div>
                <pre className="ai-code-block" dir="ltr">
                  {stdioConfig}
                </pre>
              </div>
            </div>
          ) : (
            <div key="agent" id="ai-panel-agent" role="tabpanel" aria-labelledby="ai-tab-agent" className="ai-tab-panel">
              <div className="ai-block-head">
                <span className="small">{t('ai.promptNote')}</span>
                <CopyButton
                  label={t('ai.copyPrompt')}
                  doneLabel={t('ai.copied')}
                  className="btn small"
                  text={() => agentPrompt}
                />
              </div>
              <pre className="ai-code-block ai-prompt">{agentPrompt}</pre>
            </div>
          )}
        </div>
      )}

      {(codes.length > 0 || (!loading && loadError)) && (
        <div className="ai-list-wrap" ref={listSectionRef} tabIndex={-1}>
          <h3 className="ai-list-title">{t('ai.listHeading')}</h3>
          {loadError ? (
            <div className="ai-form-actions">
              <span className="ai-inline-error" role="alert">
                {loadError}
              </span>
              <button type="button" className="btn small" onClick={() => void loadCodes()}>
                {t('ai.retry')}
              </button>
            </div>
          ) : (
            <ul className="ai-code-list">
            {codes.map((c) => {
              const isConfirming = confirmId === c.id;
              const isDeleting = deletingId === c.id;
              const rowError = deleteErrors[c.id];
              return (
                <li key={c.id} className="ai-code-row">
                  <div className="ai-code-info">
                    <div className="ai-code-head">
                      <strong className="ai-code-name">{c.label}</strong>
                      <span className={`ai-perm-badge${c.canSave ? ' save' : ''}`}>
                        {c.canSave ? t('ai.perm.save') : t('ai.perm.research')}
                      </span>
                    </div>
                    <div className="ai-code-meta muted small">
                      <span>{t('ai.created', { when: formatRelativeTime(c.createdAt, lang) })}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {c.lastUsedAt
                          ? t('ai.lastUsed', { when: formatRelativeTime(c.lastUsedAt, lang) })
                          : t('ai.neverUsed')}
                      </span>
                    </div>
                  </div>

                  {isConfirming ? (
                    <div
                      className="ai-confirm-box"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && !isDeleting) cancelConfirm(c.id);
                      }}
                    >
                      <p className="small ai-confirm-text">{t('ai.disconnectConfirm', { name: c.label })}</p>
                      <div className="ai-confirm-actions">
                        <button
                          type="button"
                          className="btn danger-ghost small"
                          ref={confirmYesRef}
                          disabled={isDeleting}
                          onClick={() => void handleDisconnect(c.id)}
                        >
                          {isDeleting ? t('ai.disconnecting') : t('ai.disconnectYes')}
                        </button>
                        <button
                          type="button"
                          className="btn ghost small"
                          disabled={isDeleting}
                          onClick={() => cancelConfirm(c.id)}
                        >
                          {t('ai.cancel')}
                        </button>
                        {rowError && (
                          <span className="ai-inline-error" role="alert">
                            {rowError}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="ai-row-actions">
                      <button
                        type="button"
                        className="btn danger-ghost small"
                        ref={(el) => {
                          disconnectBtnRefs.current[c.id] = el;
                        }}
                        onClick={() => startConfirm(c.id)}
                      >
                        {t('ai.disconnect')}
                      </button>
                      {rowError && (
                        <span className="ai-inline-error" role="alert">
                          {rowError}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
