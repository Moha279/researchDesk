import type { ReactNode } from 'react';
import { useI18n } from './i18n.tsx';

/** Fields that rarely change, closed at first. `defaults` names the values in use, so they stay visible. */
export function Advanced({ defaults, children }: { defaults: ReactNode; children: ReactNode }) {
  const { bi } = useI18n();
  return (
    <details className="advanced">
      <summary>
        <strong>{bi('Advanced', 'خيارات متقدمة')}</strong> <span className="muted small">{defaults}</span>
      </summary>
      {children}
    </details>
  );
}
