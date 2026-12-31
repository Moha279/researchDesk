import { useEffect, useState } from 'react';
import { navigate } from './route.ts';
import { useI18n } from './i18n.tsx';
import { addToCompare, COMPARE_EVENT, COMPARE_MAX, getCompareList, removeFromCompare } from './compare-list.ts';

export function CompareButton({ domain, small }: { domain: string; small?: boolean }) {
  const { t } = useI18n();
  const [list, setList] = useState(getCompareList);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const onChange = () => setList(getCompareList());
    window.addEventListener(COMPARE_EVENT, onChange);
    return () => window.removeEventListener(COMPARE_EVENT, onChange);
  }, []);
  const added = list.includes(domain);
  return (
    <button
      className={`btn ${small ? 'ghost small' : ''}`}
      title={full ? t('compare.limit', { max: COMPARE_MAX }) : undefined}
      onClick={() => {
        if (added) {
          removeFromCompare(domain);
          return;
        }
        if (!addToCompare(domain)) {
          setFull(true);
          return;
        }
        if (getCompareList().length >= 2 && !small) navigate({ view: 'compare' });
      }}
    >
      {added ? t('compare.added') : full ? t('compare.full', { max: COMPARE_MAX }) : t('compare.add')}
    </button>
  );
}
